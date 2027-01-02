/**
 * The bare-`unknown` count gate (RFC 0476).
 *
 * Counts, per declaration file a package ships, the exported functions and the
 * public or protected members whose type is `unknown` or `Promise<unknown>`, and
 * fails when a file is above its count at the base ref. `no-explicit-any` does
 * not see `unknown`, so an untyped result is written that way.
 *
 * It reads the emitted `.d.ts` and not the source, so an inferred `unknown`
 * counts the same as a written one. The base ref is built in a temporary
 * worktree that starts from a copy of this tree's build, so `tsc --build`
 * recompiles only what the branch changed and its dependents. Nothing is
 * committed: no list to seed, tighten or conflict on.
 *
 * A member with `@returnsUnknown PERMANENT` in its JSDoc, a value Ruby itself
 * does not know, or `@returnsUnknown CONVERGEABLE <story-id>` is not counted.
 *
 * It counts one more thing per file: the exported functions and public members
 * that take a callback with a parameter typed `never`, itself or as an option of
 * an object parameter. TypeScript gives an unannotated callback there a `never`
 * parameter, on which nothing can be called. A callback whose value Ruby does
 * not know takes `unknown`, so this count has no receipt.
 *
 * And a third (RFC 0486): the option parameters whose type accepts any key and
 * names none, as `options: Record<string, unknown>` does ({@link OPTIONS_NAME}).
 * An app then gets no completion, and a misspelled option compiles. A hash with
 * no key to name has `@openOptions <parameter> PERMANENT` in the JSDoc of its
 * method, or `@openOptions <parameter> CONVERGEABLE <story-id>`.
 *
 * `--types-changed <file>` appends `packages=<names>` to the file when the public
 * types of a package differ from the base ref's ({@link changedTypes}). CI runs
 * the examples type check when a program in it loads one of them, so a package PR
 * that breaks an example fails before it merges.
 *
 * `--list` prints the count per package, highest share first, and gates nothing.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import * as fs from "fs/promises";
import { constants } from "fs";
import * as os from "os";
import * as path from "path";
import { promisify } from "util";
import ts from "typescript-5";
import { pool } from "./pool.js";
import { ROOT_DIR } from "./root.js";
import { TOOLING_PACKAGES } from "./tooling-packages.js";

export const description = "gate the members typed bare `unknown` against a base ref (--list)";

const TAG = "returnsUnknown";
const RECEIPT = /^(?:PERMANENT|CONVERGEABLE [a-z0-9]+(?:-[a-z0-9]+){2,})$/;
const OPTIONS_TAG = "openOptions";

/** The parameters read as an option hash. Parameters keep Rails' names, so a Rack `env` is not one. */
const OPTIONS_NAME = /^(?:options|opts|kwargs)$|(?:Options|Opts|Kwargs)$/;

export interface UnknownCount {
  /** Exported functions and public or protected members. */
  members: number;
  /** Those typed bare `unknown`, a receipted one left out. */
  unknown: string[];
  /** Exported functions and public members taking a callback with a `never` parameter. */
  neverCallbacks: string[];
  /** Option parameters that accept any key and name none, as `name(parameter)`, a receipted one left out. */
  openOptions: string[];
  /** Receipts of the wrong shape, or on a member or a parameter they do not fit. */
  faults: string[];
}

interface Member {
  isUnknown: boolean;
  receipts: string[];
}

function isBareUnknown(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) return false;
  if (ts.isParenthesizedTypeNode(type)) return isBareUnknown(type.type);
  if (type.kind === ts.SyntaxKind.UnknownKeyword) return true;
  return (
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    type.typeName.text === "Promise" &&
    type.typeArguments?.[0]?.kind === ts.SyntaxKind.UnknownKeyword
  );
}

/** A value's type, or what it returns when it is a function written as a property. */
function valueIsUnknown(type: ts.TypeNode | undefined): boolean {
  return isBareUnknown(type && ts.isFunctionTypeNode(type) ? type.type : type);
}

/** The object types written in a value's type, through parentheses and intersections. */
function objectTypes(type: ts.TypeNode | undefined): ts.TypeLiteralNode[] {
  if (type === undefined) return [];
  if (ts.isParenthesizedTypeNode(type)) return objectTypes(type.type);
  if (ts.isIntersectionTypeNode(type)) return type.types.flatMap(objectTypes);
  return ts.isTypeLiteralNode(type) && type.members.length > 0 ? [type] : [];
}

function receiptsOf(node: ts.Node, name = TAG): string[] {
  return ts
    .getJSDocTags(node)
    .filter((tag) => tag.tagName.text === name)
    .map((tag) => (ts.getTextOfJSDocComment(tag.comment) ?? "").trim());
}

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === kind);
}

const sources = new Map<string, ts.SourceFile>();

function parse(text: string, file: string): ts.SourceFile {
  const parsed = sources.get(file);
  if (parsed?.text === text) return parsed;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ESNext, true);
  sources.set(file, source);
  return source;
}

type Declared = ts.TypeAliasDeclaration | ts.InterfaceDeclaration;

function declaredType(
  name: string,
  node: ts.Node,
  files: ReadonlyMap<string, string>,
  hops = 4,
): Declared | undefined {
  for (let owner = node.parent; owner !== undefined; owner = owner.parent) {
    const { typeParameters } = owner as { typeParameters?: readonly ts.TypeParameterDeclaration[] };
    if (typeParameters?.some((parameter) => parameter.name.text === name)) return undefined;
  }
  const source = node.getSourceFile();
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      if (statement.name.text === name) return statement;
    }
  }
  if (hops === 0) return undefined;
  for (const statement of source.statements) {
    let specifiers: readonly (ts.ImportSpecifier | ts.ExportSpecifier)[] = [];
    if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) specifiers = bindings.elements;
    } else if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      if (clause && ts.isNamedExports(clause)) specifiers = clause.elements;
    } else continue;
    const from = statement.moduleSpecifier;
    if (!from || !ts.isStringLiteral(from) || !from.text.startsWith(".")) continue;
    const found = specifiers.find((specifier) => specifier.name.text === name);
    if (!found) continue;
    const target = path.join(path.dirname(source.fileName), from.text.replace(/\.js$/, ".d.ts"));
    const text = files.get(target);
    if (text === undefined) return undefined;
    const imported = parse(text, target);
    return declaredType(
      (found.propertyName ?? found.name).text,
      imported.endOfFileToken,
      files,
      hops - 1,
    );
  }
  return undefined;
}

function isThis(parameter: ts.ParameterDeclaration): boolean {
  return ts.isIdentifier(parameter.name) && parameter.name.text === "this";
}

type Bindings = ReadonlyMap<string, { type: ts.TypeNode; bindings: Bindings }>;

/** The type arguments `node` gives `alias`, or its defaults. */
function bindArguments(
  alias: Declared,
  node: ts.NodeWithTypeArguments,
  bindings: Bindings,
): Bindings {
  const args = new Map<string, { type: ts.TypeNode; bindings: Bindings }>();
  alias.typeParameters?.forEach((parameter, i) => {
    const written = node.typeArguments?.[i];
    const argument = written ?? parameter.default;
    if (argument)
      args.set(parameter.name.text, { type: argument, bindings: written ? bindings : args });
  });
  return args;
}

function takesNeverCallback(
  type: ts.TypeNode | ts.InterfaceDeclaration | undefined,
  files: ReadonlyMap<string, string>,
  bindings: Bindings = new Map(),
  isOption = false,
  seen: ReadonlySet<ts.Node> = new Set(),
): boolean {
  const within = (node: ts.TypeNode | undefined, option = isOption): boolean =>
    takesNeverCallback(node, files, bindings, option, seen);
  const isNever = (node: ts.TypeNode | undefined, scope = bindings): boolean => {
    if (node === undefined) return false;
    if (ts.isParenthesizedTypeNode(node)) return isNever(node.type, scope);
    if (node.kind === ts.SyntaxKind.NeverKeyword) return true;
    if (!ts.isTypeReferenceNode(node) || !ts.isIdentifier(node.typeName)) return false;
    const bound = scope.get(node.typeName.text);
    if (bound) return isNever(bound.type, bound.bindings);
    const alias = declaredType(node.typeName.text, node, files);
    return (
      !!alias && ts.isTypeAliasDeclaration(alias) && alias.type.kind === ts.SyntaxKind.NeverKeyword
    );
  };
  const elementOf = (node: ts.TypeNode | undefined): ts.TypeNode | undefined => {
    if (node === undefined) return undefined;
    if (ts.isTypeOperatorNode(node)) return elementOf(node.type);
    if (ts.isArrayTypeNode(node)) return node.elementType;
    return ts.isTypeReferenceNode(node) &&
      ts.isIdentifier(node.typeName) &&
      /^(?:Readonly)?Array$/.test(node.typeName.text)
      ? node.typeArguments?.[0]
      : undefined;
  };
  const restHasNever = (node: ts.TypeNode | undefined, scope = bindings): boolean => {
    if (node === undefined) return false;
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName)) {
      const bound = scope.get(node.typeName.text);
      if (bound) return restHasNever(bound.type, bound.bindings);
    }
    if (!ts.isTupleTypeNode(node)) return isNever(elementOf(node), scope);
    return node.elements.some((element) => {
      if (ts.isRestTypeNode(element)) return restHasNever(element.type, scope);
      if (ts.isNamedTupleMember(element)) {
        return element.dotDotDotToken
          ? restHasNever(element.type, scope)
          : isNever(element.type, scope);
      }
      return isNever(ts.isOptionalTypeNode(element) ? element.type : element, scope);
    });
  };
  const hasNever = ({ parameters }: ts.SignatureDeclarationBase): boolean =>
    parameters.some(
      (parameter) =>
        !isThis(parameter) &&
        (parameter.dotDotDotToken ? restHasNever(parameter.type) : isNever(parameter.type)),
    );
  const options = (members: readonly ts.TypeElement[]): boolean =>
    members.some((member) => {
      if (ts.isCallSignatureDeclaration(member)) return hasNever(member);
      if (isOption) return false;
      if (ts.isMethodSignature(member)) return hasNever(member);
      return ts.isPropertySignature(member) && within(member.type, true);
    });

  if (type === undefined) return false;
  if (ts.isInterfaceDeclaration(type)) return options(type.members);
  if (ts.isFunctionTypeNode(type)) return hasNever(type);
  if (ts.isParenthesizedTypeNode(type) || ts.isTypeOperatorNode(type)) return within(type.type);
  if (ts.isNamedTupleMember(type) || ts.isRestTypeNode(type) || ts.isOptionalTypeNode(type)) {
    return within(type.type);
  }
  if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
    return type.types.some((arm) => within(arm));
  }
  if (ts.isArrayTypeNode(type)) return within(type.elementType);
  if (ts.isTupleTypeNode(type)) return type.elements.some((element) => within(element));
  if (ts.isTypeLiteralNode(type)) return options(type.members);
  if (ts.isIndexedAccessTypeNode(type)) {
    const { objectType, indexType } = type;
    if (!ts.isTypeLiteralNode(objectType) || !ts.isLiteralTypeNode(indexType)) return false;
    const { literal } = indexType;
    return objectType.members.some(
      (member) =>
        ts.isStringLiteral(literal) &&
        ts.isMethodSignature(member) &&
        member.name.getText() === literal.text &&
        hasNever(member),
    );
  }
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return false;
  const bound = bindings.get(type.typeName.text);
  if (bound) return takesNeverCallback(bound.type, files, bound.bindings, isOption, seen);
  if (elementOf(type)) return within(elementOf(type));
  const alias = declaredType(type.typeName.text, type, files);
  if (alias === undefined || seen.has(alias)) return false;
  const args = bindArguments(alias, type, bindings);
  const target = ts.isInterfaceDeclaration(alias) ? alias : alias.type;
  return takesNeverCallback(target, files, args, isOption, new Set([...seen, alias]));
}

/**
 * What a type says of the keys of a hash: `open` accepts any and names none,
 * `named` names one, and `none` is not a hash, or is one from another package.
 */
type Keys = "open" | "named" | "none";

const SAME_KEYS = new Set(["Partial", "Required", "Readonly", "Omit", "NonNullable"]);

function keysOf(
  type: ts.TypeNode | ts.InterfaceDeclaration | undefined,
  files: ReadonlyMap<string, string>,
  bindings: Bindings = new Map(),
  seen: ReadonlySet<ts.Node> = new Set(),
): Keys {
  const within = (node: ts.TypeNode | undefined): Keys => keysOf(node, files, bindings, seen);
  const merged = (arms: readonly Keys[]): Keys =>
    arms.includes("named") ? "named" : arms.includes("open") ? "open" : "none";
  const isAnyString = (key: ts.TypeNode | undefined): boolean =>
    key !== undefined &&
    (key.kind === ts.SyntaxKind.StringKeyword ||
      (ts.isTypeReferenceNode(key) && key.typeName.getText() === "PropertyKey") ||
      (ts.isUnionTypeNode(key) && key.types.some(isAnyString)));
  const ofMembers = (members: readonly ts.TypeElement[]): Keys => {
    if (members.some((member) => member.name !== undefined)) return "named";
    return members.some(ts.isIndexSignatureDeclaration) ? "open" : "none";
  };

  if (type === undefined) return "none";
  if (ts.isInterfaceDeclaration(type)) {
    const parents = (type.heritageClauses ?? []).flatMap((clause) =>
      clause.types.map((parent) => referenceKeys(parent.expression.getText(), parent)),
    );
    return merged([ofMembers(type.members), ...parents]);
  }
  if (ts.isParenthesizedTypeNode(type)) return within(type.type);
  if (ts.isUnionTypeNode(type)) return merged(type.types.map(within));
  if (ts.isIntersectionTypeNode(type)) {
    const arms = type.types.map(within);
    return arms.includes("none") && !arms.includes("named") ? "none" : merged(arms);
  }
  if (ts.isTypeLiteralNode(type))
    return type.members.length === 0 ? "open" : ofMembers(type.members);
  if (ts.isMappedTypeNode(type)) {
    return isAnyString(type.typeParameter.constraint) ? "open" : "named";
  }
  switch (type.kind) {
    case ts.SyntaxKind.UnknownKeyword:
    case ts.SyntaxKind.AnyKeyword:
    case ts.SyntaxKind.ObjectKeyword:
      return "open";
  }
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return "none";
  return referenceKeys(type.typeName.text, type);

  function referenceKeys(name: string, node: ts.NodeWithTypeArguments): Keys {
    const bound = bindings.get(name);
    if (bound) return keysOf(bound.type, files, bound.bindings, seen);
    const alias = declaredType(name, node, files);
    if (alias === undefined) {
      const first = node.typeArguments?.[0];
      if (name === "Record") return isAnyString(first) ? "open" : "named";
      if (name === "Pick") return "named";
      return SAME_KEYS.has(name) ? within(first) : "none";
    }
    if (seen.has(alias)) return "none";
    const args = bindArguments(alias, node, bindings);
    const target = ts.isInterfaceDeclaration(alias) ? alias : alias.type;
    return keysOf(target, files, args, new Set([...seen, alias]));
  }
}

/** The signatures of a value's type, through parentheses, unions and the aliases in `files`. */
function signaturesOf(
  type: ts.TypeNode | undefined,
  files: ReadonlyMap<string, string>,
  bindings: Bindings = new Map(),
  seen: ReadonlySet<ts.Node> = new Set(),
): { parameters: readonly ts.ParameterDeclaration[]; bindings: Bindings }[] {
  if (type === undefined) return [];
  if (ts.isFunctionTypeNode(type)) return [{ parameters: type.parameters, bindings }];
  if (ts.isParenthesizedTypeNode(type)) return signaturesOf(type.type, files, bindings, seen);
  if (ts.isUnionTypeNode(type) || ts.isIntersectionTypeNode(type)) {
    return type.types.flatMap((arm) => signaturesOf(arm, files, bindings, seen));
  }
  const calls = (members: readonly ts.TypeElement[], scope: Bindings) =>
    members
      .filter(ts.isCallSignatureDeclaration)
      .map(({ parameters }) => ({ parameters, bindings: scope }));
  if (ts.isTypeLiteralNode(type)) return calls(type.members, bindings);
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return [];
  const alias = declaredType(type.typeName.text, type, files);
  if (alias === undefined || seen.has(alias)) return [];
  const args = bindArguments(alias, type, bindings);
  if (ts.isInterfaceDeclaration(alias)) return calls(alias.members, args);
  return signaturesOf(alias.type, files, args, new Set([...seen, alias]));
}

function isInternal(node: ts.Node): boolean {
  for (let owner: ts.Node | undefined = node; owner !== undefined; owner = owner.parent) {
    if (ts.getJSDocTags(owner).some((tag) => tag.tagName.text === "internal")) return true;
  }
  return false;
}

/** A parameter's name, or for a destructured one its rest element's, `{}` when it has none. */
function optionsLabel(name: ts.BindingName): string {
  if (ts.isIdentifier(name)) return name.text;
  const rest = name.elements.find(
    (element) => ts.isBindingElement(element) && element.dotDotDotToken !== undefined,
  );
  return rest && ts.isBindingElement(rest) ? rest.name.getText() : "{}";
}

/**
 * The {@link UnknownCount} of one declaration file. Overloads of a name count
 * once. `files` holds the declarations a relative import resolves in.
 */
export function countUnknown(
  text: string,
  file = "index.d.ts",
  files: ReadonlyMap<string, string> = new Map(),
): UnknownCount {
  const source = parse(text, file);
  const neverCallbacks = new Set<string>();
  const openOptions = new Map<string, Set<string>>();
  const optionReceipts = new Map<string, Set<string>>();
  const addReceipts = (name: string, node: ts.Node): void => {
    const receipts = receiptsOf(node, OPTIONS_TAG);
    if (receipts.length === 0) return;
    optionReceipts.set(name, new Set([...(optionReceipts.get(name) ?? []), ...receipts]));
  };
  const addOptions = (name: string, node: ts.Node, type?: ts.TypeNode): void => {
    addReceipts(name, node);
    if (hasModifier(node, ts.SyntaxKind.PrivateKeyword)) return;
    if (hasModifier(node, ts.SyntaxKind.ProtectedKeyword) || isInternal(node)) return;
    const { parameters = [] } = node as { parameters?: readonly ts.ParameterDeclaration[] };
    for (const signature of type
      ? signaturesOf(type, files)
      : [{ parameters, bindings: new Map() as Bindings }]) {
      for (const parameter of signature.parameters) {
        const named = ts.isIdentifier(parameter.name);
        if (named && !OPTIONS_NAME.test(parameter.name.text)) continue;
        if (keysOf(parameter.type, files, signature.bindings) !== "open") continue;
        const open = openOptions.get(name) ?? new Set();
        openOptions.set(name, open.add(optionsLabel(parameter.name)));
      }
    }
  };
  const addCallable = (name: string, node: ts.Node, type?: ts.TypeNode): void => {
    if (type && ts.isParenthesizedTypeNode(type)) return addCallable(name, node, type.type);
    if (type && ts.isTypeLiteralNode(type)) {
      const signatures = type.members.filter(ts.isCallSignatureDeclaration);
      for (const signature of signatures) addCallable(name, signature);
      return;
    }
    const { parameters } = (type ?? node) as { parameters?: readonly ts.ParameterDeclaration[] };
    if (!parameters || (type && !ts.isFunctionTypeNode(type))) return;
    if (hasModifier(node, ts.SyntaxKind.PrivateKeyword)) return;
    if (hasModifier(node, ts.SyntaxKind.ProtectedKeyword) || isInternal(node)) return;
    const takes = (parameter: ts.ParameterDeclaration): boolean =>
      !isThis(parameter) && takesNeverCallback(parameter.type, files);
    if (parameters.some(takes)) neverCallbacks.add(name);
  };
  const members = new Map<string, Member>();
  const add = (name: string, isUnknown: boolean, node: ts.Node): void => {
    const member = members.get(name) ?? { isUnknown: false, receipts: [] };
    member.isUnknown ||= isUnknown;
    member.receipts.push(...receiptsOf(node));
    members.set(name, member);
    addReceipts(name, node);
  };
  const exported = new Set<string>();
  for (const statement of source.statements) {
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) continue;
    if (!statement.exportClause || !ts.isNamedExports(statement.exportClause)) continue;
    for (const { propertyName, name } of statement.exportClause.elements) {
      exported.add((propertyName ?? name).text);
    }
  }

  /**
   * An exported value. A ported Ruby module is an object, so its members count
   * and not the object, down through `ClassMethods` and an intersection.
   */
  const addValue = (name: string, type: ts.TypeNode | undefined, node: ts.Node): void => {
    const literals = objectTypes(type);
    if (type) {
      addCallable(name, node, type);
      addOptions(name, node, type);
    }
    if (literals.length === 0) add(name, valueIsUnknown(type), node);
    for (const { members: nodes } of literals) {
      for (const member of nodes) {
        if (!member.name) continue;
        const memberName = `${name}.${member.name.getText(source)}`;
        if (ts.isMethodSignature(member) || ts.isSetAccessorDeclaration(member)) {
          addCallable(memberName, member);
          addOptions(memberName, member);
        }
        if (ts.isMethodSignature(member) || ts.isGetAccessorDeclaration(member)) {
          add(memberName, isBareUnknown(member.type), member);
        } else if (ts.isPropertySignature(member)) {
          addValue(memberName, member.type, member);
        }
      }
    }
  };

  const typeMembers = (
    owner: string,
    nodes: readonly (ts.ClassElement | ts.TypeElement)[],
    isClass: boolean,
  ): void => {
    for (const node of nodes) {
      if (hasModifier(node, ts.SyntaxKind.PrivateKeyword)) continue;
      if (ts.isConstructorDeclaration(node)) {
        addCallable(`${owner}.new`, node);
        addOptions(`${owner}.new`, node);
      }
      if (!node.name || ts.isPrivateIdentifier(node.name)) continue;
      const isStatic = hasModifier(node, ts.SyntaxKind.StaticKeyword);
      const name = `${owner}${isStatic ? "." : "#"}${node.name.getText(source)}`;
      if (ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) {
        if (!isClass && node.type) {
          addCallable(name, node, node.type);
          addOptions(name, node, node.type);
        }
      } else {
        addCallable(name, node);
        addOptions(name, node);
      }
      if (
        ts.isMethodDeclaration(node) ||
        ts.isMethodSignature(node) ||
        ts.isGetAccessorDeclaration(node)
      ) {
        add(name, isBareUnknown(node.type), node);
      } else if (ts.isPropertyDeclaration(node) || ts.isPropertySignature(node)) {
        if (isClass) addValue(name, node.type, node);
        else add(name, isBareUnknown(node.type), node);
      }
    }
  };

  const visit = (statements: readonly ts.Statement[], scope: string, all: boolean): void => {
    const isShipped = (node: ts.Node, name: string): boolean =>
      all || hasModifier(node, ts.SyntaxKind.ExportKeyword) || exported.has(name);
    for (const node of statements) {
      if (ts.isFunctionDeclaration(node)) {
        const name = node.name?.text ?? "default";
        if (isShipped(node, name)) {
          add(`${scope}${name}`, isBareUnknown(node.type), node);
          addCallable(`${scope}${name}`, node);
          addOptions(`${scope}${name}`, node);
        }
      } else if (ts.isVariableStatement(node)) {
        for (const declaration of node.declarationList.declarations) {
          const name = declaration.name.getText(source);
          if (isShipped(node, name)) {
            addValue(`${scope}${name}`, declaration.type, declaration);
          }
        }
      } else if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) {
        const name = node.name?.text ?? "default";
        if (isShipped(node, name)) {
          typeMembers(`${scope}${name}`, node.members, ts.isClassDeclaration(node));
        }
      } else if (ts.isModuleDeclaration(node) && node.body && ts.isModuleBlock(node.body)) {
        const name = node.name.text;
        if (isShipped(node, name) || ts.isStringLiteral(node.name)) {
          visit(node.body.statements, `${scope}${name}.`, true);
        }
      }
    }
  };
  visit(source.statements, "", false);

  const count: UnknownCount = {
    members: members.size,
    unknown: [],
    neverCallbacks: [...neverCallbacks],
    openOptions: [],
    faults: [],
  };
  for (const [name, receipts] of optionReceipts) {
    const open = openOptions.get(name);
    for (const receipt of receipts) {
      const [parameter, ...rest] = receipt.split(/\s+/);
      if (!/^[\w$]+$/.test(parameter) || !RECEIPT.test(rest.join(" "))) {
        count.faults.push(
          `${name}: @${OPTIONS_TAG} takes <parameter> and PERMANENT or CONVERGEABLE <story-id>, ` +
            `not ${JSON.stringify(receipt)}`,
        );
      } else if (!open?.has(parameter)) {
        count.faults.push(
          `${name}: @${OPTIONS_TAG} ${parameter}, which is not an option parameter that names no key`,
        );
      }
      open?.delete(parameter);
    }
  }
  for (const [name, open] of openOptions) {
    for (const parameter of open) count.openOptions.push(`${name}(${parameter})`);
  }
  for (const [name, { isUnknown, receipts }] of members) {
    if (isUnknown && receipts.length === 0) count.unknown.push(name);
    for (const receipt of receipts) {
      if (!RECEIPT.test(receipt)) {
        count.faults.push(
          `${name}: @${TAG} takes PERMANENT or CONVERGEABLE <story-id>, not ${JSON.stringify(receipt)}`,
        );
      } else if (!isUnknown) {
        count.faults.push(`${name}: @${TAG} on a member that is not \`unknown\``);
      }
    }
  }
  return count;
}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, { cwd, maxBuffer: 1 << 26 });
  return stdout;
}

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

async function shippedPackages(root: string): Promise<string[]> {
  const names: string[] = [];
  for (const name of (await fs.readdir(path.join(root, "packages"))).sort()) {
    const manifest = path.join(root, "packages", name, "package.json");
    if (TOOLING_PACKAGES.has(name) || !(await exists(manifest))) continue;
    const { private: isPrivate } = JSON.parse(await fs.readFile(manifest, "utf8")) as {
      private?: boolean;
    };
    if (!isPrivate) names.push(name);
  }
  return names;
}

/**
 * What the shipped packages publish to a type checker, by repo-relative path: the
 * text of each declaration file under `dist/` and `types/`, and the entry points
 * of each `package.json`.
 */
async function declarations(
  root: string,
  packages: readonly string[],
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const name of packages) {
    const manifest = path.join(root, "packages", name, "package.json");
    if (!(await exists(manifest))) continue;
    const { types, exports, publishConfig } = JSON.parse(await fs.readFile(manifest, "utf8"));
    files.set(path.relative(root, manifest), JSON.stringify({ types, exports, publishConfig }));
    for (const directory of ["dist", "types"]) {
      const dir = path.join(root, "packages", name, directory);
      const entries = (await exists(dir)) ? await fs.readdir(dir, { recursive: true }) : [];
      for (const entry of entries.sort()) {
        if (!/\.d\.m?ts$/.test(entry)) continue;
        const file = path.join(dir, entry);
        files.set(path.relative(root, file), await fs.readFile(file, "utf8"));
      }
    }
  }
  return files;
}

const BUILD_INPUT =
  /^(?:packages\/[^/]+\/(?:lib\/.*\.[cm]?tsx?|types\/.*\.d\.m?ts|wasm\/.*\.d\.mts\.append|tsconfig[^/]*\.json|package\.json)|tsconfig[^/]*\.json|package\.json|pnpm-lock\.yaml)$/;

async function changedInputs(ref: string, cwd: string): Promise<string[]> {
  const diffed = await git(["diff", "--name-only", "--no-renames", ref], cwd);
  const untracked = await git(["ls-files", "--others", "--exclude-standard"], cwd);
  return `${diffed}${untracked}`.split("\n").filter((file) => BUILD_INPUT.test(file));
}

/** The declaration file at the base ref of each one whose source was renamed since. */
async function renamedFrom(ref: string, cwd: string): Promise<Map<string, string>> {
  const status = await git(["diff", "-M", "-l0", "--name-status", "--diff-filter=R", ref], cwd);
  const emitted = (file: string): string =>
    file.replace(/^(packages\/[^/]+)\/lib\/(.*)\.ts$/, "$1/dist/$2.d.ts");
  return new Map(
    status
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => line.split("\t"))
      .map(([, from, to]) => [emitted(to), emitted(from)]),
  );
}

/**
 * Copies `packages/<name>/node_modules` as links. pnpm writes them relative, so
 * a workspace package resolves inside the new tree and not in this one.
 */
async function copyLinks(from: string, to: string): Promise<void> {
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    const [source, target] = [path.join(from, entry.name), path.join(to, entry.name)];
    if (entry.isSymbolicLink()) {
      await fs.mkdir(to, { recursive: true });
      await fs.symlink(await fs.readlink(source), target);
    } else if (entry.isDirectory() && entry.name.startsWith("@")) {
      await copyLinks(source, target);
    }
  }
}

/**
 * Dates the files of `tree` that are the same in `cwd` before the copied build,
 * so `tsc --build` finds only the others newer than it.
 */
async function ageUnchanged(tree: string, ref: string, cwd: string): Promise<void> {
  const changed = new Set(
    (await git(["diff", "--name-only", "--no-renames", "-z", ref], cwd)).split("\0"),
  );
  const tracked = (await git(["ls-files", "-z", "--", "packages", "tsconfig*.json"], tree)).split(
    "\0",
  );
  await pool(
    tracked.filter((file) => file !== "" && !changed.has(file)),
    64,
    (file) => fs.lutimes(path.join(tree, file), 0, 0),
  );
}

/**
 * Whether `ref`'s lockfile has a line `cwd`'s has not: a dependency the branch
 * dropped, or resolves to another version. One it only added leaves every
 * dependency of the base installed.
 */
export async function lockfileLost(ref: string, cwd: string): Promise<boolean> {
  const stat = await git(["diff", "--text", "--numstat", ref, "--", "pnpm-lock.yaml"], cwd);
  return stat !== "" && stat.split("\t")[1] !== "0";
}

/**
 * Builds the declarations of `ref`, checked out in `tree`, from a copy of the
 * build in `cwd`. The base is installed from its own lockfile when it needs a
 * dependency, or a version of one, that `cwd` no longer has; otherwise the
 * links of `cwd` do.
 */
async function buildAt(
  tree: string,
  ref: string,
  packages: readonly string[],
  cwd: string,
): Promise<void> {
  await ageUnchanged(tree, ref, cwd);
  const install = await lockfileLost(ref, cwd);
  if (install) {
    await promisify(execFile)(
      "pnpm",
      ["install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts"],
      { cwd: tree, maxBuffer: 1 << 26 },
    ).catch(({ stdout }: { stdout: string }) => {
      throw new Error(`unknown-count gate: the base ref does not install:\n${stdout}`);
    });
  } else {
    await fs.symlink(path.join(cwd, "node_modules"), path.join(tree, "node_modules"));
  }
  const names = (await fs.readdir(path.join(tree, "packages"))).sort();
  for (const name of names) {
    const [from, to] = [path.join(cwd, "packages", name), path.join(tree, "packages", name)];
    if (!install && (await exists(path.join(from, "node_modules")))) {
      await copyLinks(path.join(from, "node_modules"), path.join(to, "node_modules"));
    }
    for (const built of ["dist", "tsconfig.tsbuildinfo"]) {
      if (!(await exists(path.join(from, built)))) continue;
      await fs.cp(path.join(from, built), path.join(to, built), {
        recursive: true,
        mode: constants.COPYFILE_FICLONE,
        preserveTimestamps: true,
      });
    }
  }
  if (await git(["diff", "--name-only", ref, "--", "packages/libxml2-wasm"], cwd)) {
    const wasm = path.join(tree, "packages/libxml2-wasm");
    const { scripts } = JSON.parse(await fs.readFile(path.join(wasm, "package.json"), "utf8"));
    await promisify(execFile)("sh", ["-c", scripts.build], { cwd: wasm });
  }
  const tsc = path.join(cwd, "node_modules/.bin/tsc");
  const projects: string[] = [];
  for (const name of packages) {
    const project = `packages/${name}/tsconfig.json`;
    if (await exists(path.join(tree, project))) projects.push(project);
  }
  await promisify(execFile)(tsc, ["--build", ...projects], {
    cwd: tree,
    maxBuffer: 1 << 26,
  }).catch(({ stdout }: { stdout: string }) => {
    throw new Error(`unknown-count gate: the base ref does not build:\n${stdout}`);
  });
}

/** The declarations of `ref`, built in a temporary worktree that is removed afterwards. */
async function declarationsAt(
  ref: string,
  packages: readonly string[],
  cwd: string,
): Promise<Map<string, string>> {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), "unknown-count-"));
  const tree = path.join(parent, "base");
  await git(["worktree", "add", "--detach", tree, ref], cwd);
  try {
    await buildAt(tree, ref, packages, cwd);
    return await declarations(tree, packages);
  } finally {
    await git(["worktree", "remove", "--force", tree], cwd).catch(() => "");
    await fs.rm(parent, { recursive: true, force: true });
  }
}

/** The files of `current` above their count in `base`, with the members to look at. */
export function unknownExceedances(
  base: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  renamed: ReadonlyMap<string, string> = new Map(),
): string[] {
  const rows: string[] = [];
  for (const [file, text] of current) {
    const was = base.get(file) ?? base.get(renamed.get(file) ?? "") ?? "";
    if (was === text) continue;
    const now = countUnknown(text, file).unknown;
    const then = countUnknown(was, file).unknown;
    if (now.length <= then.length) continue;
    const added = now.filter((name) => !then.includes(name));
    rows.push(`  ${file}: ${then.length} → ${now.length} (${added.join(", ")})`);
  }
  return rows;
}

/** The files of `current` with more members taking a `never` callback than in `base`. */
export function neverCallbackExceedances(
  base: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  renamed: ReadonlyMap<string, string> = new Map(),
): string[] {
  const rows: string[] = [];
  for (const [file, text] of current) {
    const now = countUnknown(text, file, current).neverCallbacks;
    if (now.length === 0) continue;
    const from = base.has(file) ? file : (renamed.get(file) ?? file);
    const then = countUnknown(base.get(from) ?? "", from, base).neverCallbacks;
    if (now.length <= then.length) continue;
    const added = now.filter((name) => !then.includes(name));
    rows.push(`  ${file}: ${then.length} → ${now.length} (${added.join(", ")})`);
  }
  return rows;
}

/** The files of `current` with more option parameters that name no key than in `base`. */
export function openOptionsExceedances(
  base: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
  renamed: ReadonlyMap<string, string> = new Map(),
): string[] {
  const above = [...current]
    .map(([file, text]) => ({ file, now: countUnknown(text, file, current).openOptions }))
    .filter(({ now }) => now.length > 0);
  const rows: string[] = [];
  for (const { file, now } of above) {
    const from = base.has(file) ? file : (renamed.get(file) ?? file);
    const then = countUnknown(base.get(from) ?? "", from, base).openOptions;
    if (now.length <= then.length) continue;
    const added = now.filter((name) => !then.includes(name));
    rows.push(`  ${file}: ${then.length} → ${now.length} (${added.join(", ")})`);
  }
  return rows;
}

function withoutComments(text: string, file: string): string {
  return ts.createPrinter({ removeComments: true }).printFile(parse(text, file));
}

/**
 * The files of {@link declarations} that are not the same in `base` and `current`,
 * comments aside. An `@internal` declaration counts, since an app calls and
 * overrides what Ruby has private. So does a private member, whose name is all a
 * declaration file keeps of it: a first one makes its class nominal.
 */
export function changedTypes(
  base: ReadonlyMap<string, string>,
  current: ReadonlyMap<string, string>,
): string[] {
  return [...new Set([...base.keys(), ...current.keys()])].sort().filter((file) => {
    const [was, now] = [base.get(file) ?? "", current.get(file) ?? ""];
    if (was === now) return false;
    return file.endsWith(".json") || withoutComments(was, file) !== withoutComments(now, file);
  });
}

function list(files: ReadonlyMap<string, string>): string {
  const packages = new Map<string, { members: number; unknown: number; open: number }>();
  for (const [file, text] of files) {
    const name = file.split(path.sep)[1];
    const row = packages.get(name) ?? { members: 0, unknown: 0, open: 0 };
    const { members, unknown, openOptions } = countUnknown(text, file, files);
    packages.set(name, {
      members: row.members + members,
      unknown: row.unknown + unknown.length,
      open: row.open + openOptions.length,
    });
  }
  const share = ({ members, unknown }: { members: number; unknown: number }): number =>
    members === 0 ? 0 : unknown / members;
  const rows = [...packages]
    .sort(([a, x], [b, y]) => share(y) - share(x) || (a < b ? -1 : 1))
    .map(
      ([name, row]) =>
        `${name.padEnd(32)}${String(row.unknown).padStart(6)} of ${String(row.members).padStart(6)}  ` +
        `${`${Math.round(share(row) * 100)}%`.padStart(4)}${String(row.open).padStart(8)} open options`,
    );
  const open = [...packages.values()].reduce((sum, row) => sum + row.open, 0);
  return [...rows, `${open} option parameters name no key`].join("\n");
}

export async function main(argv: readonly string[] = [], cwd = ROOT_DIR): Promise<string> {
  const packages = await shippedPackages(cwd);
  const published = await declarations(cwd, packages);
  const counted = (files: ReadonlyMap<string, string>): Map<string, string> =>
    new Map([...files].filter(([file]) => /^packages\/[^/]+\/dist\/.*\.d\.ts$/.test(file)));
  const current = counted(published);
  if (current.size === 0) throw new Error("unknown-count gate: run `pnpm build` first");
  if (argv.includes("--list")) return list(current);
  const faults = [...current]
    .filter(([, text]) => text.includes(`@${TAG}`) || text.includes(`@${OPTIONS_TAG}`))
    .flatMap(([file, text]) =>
      countUnknown(text, file, current).faults.map((f) => `  ${file}: ${f}`),
    );
  if (faults.length > 0) throw new Error(`unknown-count gate:\n${faults.join("\n")}`);

  const i = argv.indexOf("--base");
  if (i >= 0 && argv[i + 1] === undefined) throw new Error("usage: --base <ref>");
  const baseRef = i >= 0 ? argv[i + 1] : "origin/main";
  const ref = (
    await git(i >= 0 ? ["rev-parse", baseRef] : ["merge-base", baseRef, "HEAD"], cwd)
  ).trim();
  const inputs = await changedInputs(ref, cwd);
  if (inputs.length === 0) return `unknown-count gate: OK (nothing built differs from ${baseRef})`;
  const publishedAtBase = await declarationsAt(ref, packages, cwd);
  const base = counted(publishedAtBase);
  const typesChanged = argv.indexOf("--types-changed");
  if (typesChanged >= 0) {
    const output = argv[typesChanged + 1];
    if (output === undefined) throw new Error("usage: --types-changed <file>");
    const changed = changedTypes(publishedAtBase, published).map((file) => file.split(path.sep)[1]);
    if (changed.length > 0)
      await fs.appendFile(output, `packages=${[...new Set(changed)].join(" ")}\n`);
  }
  const renamed = await renamedFrom(ref, cwd);
  const never = neverCallbackExceedances(base, current, renamed);
  if (never.length > 0) {
    throw new Error(
      `unknown-count gate: ${never.length} declaration file(s) with more members taking a ` +
        `callback with a \`never\` parameter than at ${baseRef} (${ref.slice(0, 10)}):\n` +
        `${never.join("\n")}\nGive the callback's parameter the type the Ruby method yields, or ` +
        `\`unknown\` where Ruby does not know it.`,
    );
  }
  const open = openOptionsExceedances(base, current, renamed);
  if (open.length > 0) {
    throw new Error(
      `unknown-count gate: ${open.length} declaration file(s) with more option parameters that ` +
        `name no key than at ${baseRef} (${ref.slice(0, 10)}):\n${open.join("\n")}\n` +
        `Name the keys the Ruby method reads in the parameter's type. Where there is no key to ` +
        `name, write \`@${OPTIONS_TAG} <parameter> PERMANENT\` in the method's JSDoc.`,
    );
  }
  const grew = unknownExceedances(base, current, renamed);
  if (grew.length > 0) {
    throw new Error(
      `unknown-count gate: ${grew.length} declaration file(s) with more members typed bare ` +
        `\`unknown\` than at ${baseRef} (${ref.slice(0, 10)}):\n${grew.join("\n")}\n` +
        `Give each the type the Ruby method returns. For a value Ruby itself does not know, ` +
        `write \`@${TAG} PERMANENT\` in its JSDoc.`,
    );
  }
  return `unknown-count gate: OK (${current.size} declaration files, against ${ref.slice(0, 10)})`;
}
