import type ts5 from "typescript-5";
import * as ts from "./ts-ast.js";
import { flowFrom, isCopied, valueFlow, writtenFrom } from "./value-flow.js";
import { bySource } from "./by-source.js";
import {
  bindingOf,
  classOf,
  declarationsOf,
  holderOf,
  importedNodes,
  isShadowed,
  isFunction,
  isImported,
  ownerOf,
  scopeOf,
  usersOf,
  type Link,
} from "./module-links.js";
import {
  isIncludedList,
  qualifiedType,
  readIncludedCalls,
  type IncludedList,
} from "./included-calls.js";
import {
  readMacroCall,
  UNKNOWN,
  type ConstantOf,
  type MacroCall,
  type WrittenInterface,
} from "./model-macros.js";
import { AR_BASE, isBaseType } from "./resolve-target.js";
import { isAssociationCall, type InheritedDeclarations } from "./inherited-declarations.js";

export type AssociationKind = "hasMany" | "hasAndBelongsToMany" | "belongsTo" | "hasOne";

export interface AttributeCall {
  kind: "attribute";
  name: string;
  trailsType: string;
  options: RecordLiteral;
}

export interface AssociationCall {
  kind: AssociationKind;
  name: string;
  options: RecordLiteral;
  klass?: string;
}

export interface SecurePasswordCall {
  kind: "hasSecurePassword";
  attribute: string;
  resetToken: "byDefault" | "withOptions" | null;
}

export interface SecureTokenCall {
  kind: "hasSecureToken";
  attribute: string;
}

export interface StoreAccessorCall {
  kind: "storeAccessor";
  accessors: string[];
}

export interface DelegatedTypeCall {
  kind: "delegatedType";
  name: string;
  types: string[];
  primaryKey: string | null;
}

export interface NestedAttributesCall {
  kind: "acceptsNestedAttributesFor";
  names: string[];
}

export interface ScopeCall {
  kind: "scope";
  name: string;
  paramsAfterThis: string[];
  typeParameters?: string[];
  returns?: ScopeReturn[];
  isAsync?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface ScopeReturn {
  type?: string;
  through?: string;
  isFalsy?: boolean;
}

const AR_RELATION = `import("@blazetrails/activerecord").Relation`;
/** @noRailsEquivalent PERMANENT */
export const SCOPE_RELATION = "__Relation";

/** @noRailsEquivalent PERMANENT */
export interface SerializeCall {
  kind: "serialize";
  name: string;
}

export interface EnumCall {
  kind: "enum";
  attr: string;
  values: string[];
  mappedValues: string[];
  options: RecordLiteral;
}

export interface AliasAttributeCall {
  kind: "aliasAttribute";
  name: string;
  target: string;
}

export type RuntimeCall =
  | AttributeCall
  | AssociationCall
  | SecurePasswordCall
  | SecureTokenCall
  | StoreAccessorCall
  | DelegatedTypeCall
  | NestedAttributesCall
  | ScopeCall
  | EnumCall
  | AliasAttributeCall
  | SerializeCall
  | MacroCall;

/** @internal */
export interface IncludeCall {
  className: string;
  moduleExpr: string;
  classExported: boolean;
  classTypeParams: string;
}

export type RecordLiteral = Record<string, string>;

/** @noRailsEquivalent PERMANENT */
export const SUPERCLASS = "super";

/** @noRailsEquivalent PERMANENT */
export interface SkippedAttributes {
  names: string[];
  ancestors: string[];
  dynamic: boolean;
  constants?: string[];
  shares?: string[];
}

/** @noRailsEquivalent PERMANENT */
export const SKIP_LIST = "skipTimeZoneConversionForAttributes";

const ARRAY_MUTATORS = new Set([
  "push",
  "unshift",
  "splice",
  "pop",
  "shift",
  "sort",
  "reverse",
  "fill",
  "copyWithin",
]);

export interface ClassInfo {
  name: string;
  fileName: string;
  classDecl: ts.ClassDeclaration;
  openBracePos: number;
  calls: RuntimeCall[];
  existingMembers: Set<string>;
  definedMembers: Set<string>;
  existingStaticMembers: Set<string>;
  definedStaticMembers: Set<string>;
  declaredRelationScopes: Set<string>;
  classMethods: Map<string, ts.MethodDeclaration[]>;
  existingMemberTypes: Map<string, string>;
  writtenInterfaces: WrittenInterface[];
  extendsType: (typeName: string, from: string) => boolean;
  skip: boolean;
  noSchema: boolean;
  abstract: boolean;
  dynamicTableName: boolean;
  skipSchemaColumns: Set<string>;
  calledAt: Map<RuntimeCall, number>;
  includedCalls: readonly RuntimeCall[];
  includedLists: IncludedList[];
  constants: Map<string, string | undefined>;
  skipTimeZoneConversionForAttributes?: SkippedAttributes;
  mutatesInheritedList?: boolean;
  tableName?: string;
  tableNamePrefix?: string;
  primaryKey?: string | null;
}

export interface WalkOptions {
  isModelClass: (cls: ts.ClassDeclaration) => boolean;
  inheritedDeclarations?: ReadonlyMap<string, InheritedDeclarations>;
  macroAssociations?: ReadonlyMap<string, readonly AssociationCall[]>;
  link?: Link;
}

export function walk(sourceFile: ts.SourceFile, opts: WalkOptions): ClassInfo[] {
  return withLink(opts.link, () => walkIn(sourceFile, opts));
}

function walkIn(sourceFile: ts.SourceFile, opts: WalkOptions): ClassInfo[] {
  const out: ClassInfo[] = [];

  const isModel = opts.isModelClass;
  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) && node.name && isModel(node)) {
      out.push(buildClassInfo(node, sourceFile, opts));
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);

  const visitModelEnum = (node: ts.Node): void => {
    if (ts.isExpressionStatement(node)) {
      const call = node.expression;
      if (
        ts.isCallExpression(call) &&
        ts.isPropertyAccessExpression(call.expression) &&
        ts.isIdentifier(call.expression.expression) &&
        call.expression.name.text === "enum"
      ) {
        const enumCall = readEnumCall(call);
        if (enumCall) {
          const info = resolveLexicalClassInfo(out, node, call.expression.expression.text);
          if (info) info.calls.push(enumCall);
        }
      }
    }
    node.forEachChild(visitModelEnum);
  };
  visitModelEnum(sourceFile);

  recordMergedInterfaceMembers(sourceFile, out);
  readSkipAssignments(sourceFile, out, opts.link);

  return out;
}

function isRelationScopes({ name, parent }: ts.InterfaceDeclaration): boolean {
  if (name.text !== "RelationScopes" || !ts.isModuleBlock(parent)) return false;
  return lastName(parent.parent) === "@blazetrails/activerecord";
}

function recordMergedInterfaceMembers(sourceFile: ts.SourceFile, out: readonly ClassInfo[]): void {
  const references = referencesIn(sourceFile);
  const visit = (node: ts.Node): void => {
    if (ts.isInterfaceDeclaration(node)) {
      const scopes = isRelationScopes(node) ? node.members : [];
      for (const info of out) {
        for (const scope of scopes) {
          const name = lastName(scope);
          const isProperty = scope.kind === ts.SyntaxKind.PropertySignature;
          const isOwn = nodesIn(scope).some((n) => ts.isIdentifier(n) && n.text === info.name);
          const isDeclared = isOwn && info.existingStaticMembers.has(name ?? "");
          if (name && (isProperty || isDeclared)) info.declaredRelationScopes.add(name);
        }
        if (info.name !== node.name.text) continue;
        for (const clause of node.heritageClauses ?? []) {
          for (const { name, node } of references(clause)) {
            info.writtenInterfaces.push({ name, shape: readShape(node.typeArguments?.[0]) });
          }
          const { extendsType } = info;
          info.extendsType = (typeName, from) =>
            extendsType(typeName, from) ||
            referencesIn(sourceFile, from)(clause).some(({ name }) => name === typeName);
        }
        for (const m of node.members) {
          const name = (m as Partial<ts.NamedMemberBase>).name;
          if (!name) continue;
          if (ts.isIdentifier(name) || ts.isStringLiteralLikeNode(name)) {
            info.existingMembers.add(name.text);
            const type = (m as { type?: ts.TypeNode }).type;
            if (m.kind === ts.SyntaxKind.PropertySignature && type) {
              info.existingMemberTypes.set(name.text, type.getText());
            }
          }
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sourceFile);
}

type TypeReference = ts.ExpressionWithTypeArguments | ts.TypeReferenceNode;

function referencesIn(
  sourceFile: ts.SourceFile,
  from?: string,
): (node: ts.Node) => { name: string; node: TypeReference }[] {
  const isFrom = (specifier: ts.Node): boolean =>
    from === undefined || `${lastName(specifier)}/`.startsWith(`${from}/`);
  const foreign = new Set<string>();
  const importedNames = new Map<string, string>();
  const declared = new Map<string, ts.Node>();
  for (const stmt of sourceFile.statements) {
    if (ts.isTypeAliasDeclaration(stmt) || ts.isInterfaceDeclaration(stmt)) {
      declared.set(stmt.name.text, stmt);
      if (from !== undefined) foreign.add(stmt.name.text);
    }
    if (!ts.isImportDeclaration(stmt)) continue;
    const named = stmt.importClause?.namedBindings;
    if (!named) continue;
    if (ts.isNamespaceImport(named) && !isFrom(stmt.moduleSpecifier)) foreign.add(named.name.text);
    if (!ts.isNamedImports(named)) continue;
    for (const el of named.elements) {
      if (!isFrom(stmt.moduleSpecifier)) foreign.add(el.name.text);
      else if (el.propertyName) importedNames.set(el.name.text, el.propertyName.text);
    }
  }

  return (root) => {
    const references: { name: string; node: TypeReference }[] = [];
    const seen = new Set<ts.Node>();
    const visit = (node: ts.Node): void => {
      if (seen.has(node)) return;
      seen.add(node);
      const reference = ts.isExpressionWithTypeArguments(node)
        ? node.expression
        : ts.isTypeReferenceNode(node)
          ? node.typeName
          : undefined;
      if (reference) {
        const text = reference.getText();
        const name = text.replace(/^.*\./s, "");
        const isForeign = foreign.has(text.replace(/\..*$/s, ""));
        if (!isForeign)
          references.push({ name: importedNames.get(name) ?? name, node: node as TypeReference });
        const target = declared.get(name);
        if (target) visit(target);
      }
      node.forEachChild(visit);
    };
    visit(root);
    return references;
  };
}

function readShape(shape: ts.TypeNode | undefined): WrittenInterface["shape"] {
  if (!shape || !ts.isTypeLiteralNode(shape)) return undefined;
  const read: Record<string, string | typeof UNKNOWN> = {};
  for (const m of shape.members) {
    if (!ts.isPropertySignatureDeclaration(m)) continue;
    const literal = m.type && ts.isLiteralTypeNode(m.type) ? m.type.literal : undefined;
    read[m.name.getText()] =
      literal && ts.isStringLiteralLikeNode(literal) ? literal.text : UNKNOWN;
  }
  return read;
}

function resolveLexicalClassInfo(
  out: readonly ClassInfo[],
  usage: ts.Node,
  name: string,
): ClassInfo | undefined {
  for (let node: ts.Node | undefined = usage.parent; node; node = node.parent) {
    const statements = ts.isSourceFile(node)
      ? node.statements
      : ts.isBlock(node) || ts.isModuleBlock(node)
        ? node.statements
        : undefined;
    if (!statements) continue;
    for (const stmt of statements) {
      if (ts.isClassDeclaration(stmt) && stmt.name?.text === name) {
        const info = out.find((c) => c.classDecl === stmt);
        if (info) return info;
      }
    }
  }
  return out.find((c) => c.name === name);
}

function buildClassInfo(
  cls: ts.ClassDeclaration,
  sourceFile: ts.SourceFile,
  { inheritedDeclarations, macroAssociations, link }: WalkOptions,
): ClassInfo {
  const included = link && readIncludedCalls(cls, link);
  const info: ClassInfo = {
    name: cls.name!.text,
    fileName: sourceFile.fileName,
    classDecl: cls,
    openBracePos: findOpenBrace(sourceFile.text, cls),
    calls: [],
    existingMembers: new Set(),
    definedMembers: new Set(),
    existingStaticMembers: new Set(),
    definedStaticMembers: new Set(),
    declaredRelationScopes: new Set(),
    classMethods: new Map(),
    existingMemberTypes: new Map(),
    writtenInterfaces: [],
    extendsType: () => false,
    skip: hasSkipMarker(cls, sourceFile),
    noSchema: hasMarker(cls, sourceFile, /@trails-typegen\s+no-schema\b/),
    abstract: false,
    dynamicTableName: false,
    skipSchemaColumns: parseSkipColumns(cls, sourceFile),
    calledAt: new Map(
      included?.calledAt ??
        inheritedDeclarations?.get(constantKey(sourceFile, cls.name!.text))?.calledAt,
    ),
    includedCalls:
      included?.calls ??
      inheritedDeclarations?.get(constantKey(sourceFile, cls.name!.text))?.includedCalls ??
      [],
    includedLists: included?.lists ?? [],
    constants: new Map(
      link ? [] : inheritedDeclarations?.get(constantKey(sourceFile, cls.name!.text))?.constants,
    ),
  };
  const constantOf: ConstantOf = (name) => {
    if (isShadowed(name)) return undefined;
    const constant = link ? classOf(name, link) : undefined;
    if (constant !== undefined || (link && isImported(name)))
      info.constants.set(name.text, constant);
    return info.constants.get(name.text);
  };

  for (const member of cls.members) {
    readSkipMember(member, info, link);
    if (info.skip) {
      readSkippedMember(member, info, constantOf);
      continue;
    }
    recordExistingMember(member, info);
    if (ts.isClassStaticBlockDeclaration(member)) {
      for (const s of member.body.statements) {
        readStaticAssignment(s, info);
        const call = readCall(s, constantOf);
        if (!call) continue;
        info.calls.push(call);
        info.calledAt.set(call, s.pos);
      }
    }
  }
  if (!info.skip) {
    info.calls.push(...info.includedCalls);
    info.calls = lastDefined(inOrder(info));
    info.calls.push(...(macroAssociations?.get(info.name) ?? []));
  }

  return info;
}

function inOrder({ calls, calledAt }: ClassInfo): RuntimeCall[] {
  const at = (call: RuntimeCall): number => calledAt.get(call) ?? Infinity;
  return [...calls].sort((a, b) => at(a) - at(b) || 0);
}

function lastDefined(defined: readonly RuntimeCall[]): RuntimeCall[] {
  const calls = defined.flatMap((call): RuntimeCall[] => {
    if (call.kind !== "delegatedType") return [call];
    return [{ kind: "belongsTo", name: call.name, options: { polymorphic: "true" } }, call];
  });
  const associations = new Map(calls.filter(isAssociationCall).map((c) => [c.name, c]));
  const attributes = new Map(calls.filter((c) => c.kind === "attribute").map((c) => [c.name, c]));
  return calls.filter((call) => {
    if (isAssociationCall(call)) return associations.get(call.name) === call;
    return call.kind !== "attribute" || attributes.get(call.name) === call;
  });
}

function readSkippedMember(member: ts.ClassElement, info: ClassInfo, constantOf: ConstantOf): void {
  if (!ts.isClassStaticBlockDeclaration(member)) {
    const { modifiers } = member as Partial<ts.NamedMemberBase>;
    const name = lastName(member);
    if (name !== undefined && modifiers?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword))
      info.existingStaticMembers.add(name);
    return;
  }
  for (const s of member.body.statements) {
    const call = readCall(s, constantOf);
    if (call && /^(macro|scope)$/.test(call.kind)) info.calls.push(call);
  }
}

const ACTIVE_RECORD_BASE_PATH =
  /(?:@blazetrails|\/packages)\/activerecord\/(?:lib|dist|src)\/base\.(?:d\.)?[cm]?ts$/;

export function isActiveRecordBaseFile(fileName: string): boolean {
  return ACTIVE_RECORD_BASE_PATH.test(fileName);
}

const ACTION_MAILER_BASE_PATH =
  /(?:@blazetrails|\/packages)\/actionmailer\/(?:lib|dist|src)\/base\.(?:d\.)?[cm]?ts$/;

/** @noRailsEquivalent PERMANENT */
export function isActionMailerBaseFile(fileName: string): boolean {
  return ACTION_MAILER_BASE_PATH.test(fileName);
}

/** @noRailsEquivalent PERMANENT */
export function mailerActions(info: ClassInfo): string[] {
  if (info.skip || info.classDecl.typeParameters?.length) return [];
  const actions = new Set<string>();
  for (const member of info.classDecl.members) {
    if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)) continue;
    const hidden = (member.modifiers ?? []).some(
      (m) =>
        m.kind === ts.SyntaxKind.StaticKeyword ||
        m.kind === ts.SyntaxKind.PrivateKeyword ||
        m.kind === ts.SyntaxKind.ProtectedKeyword,
    );
    const name = member.name.text;
    if (!hidden && !info.existingStaticMembers.has(name)) actions.add(name);
  }
  return [...actions];
}

function findOpenBrace(text: string, cls: ts.ClassDeclaration): number {
  const after = cls.name?.end ?? cls.pos;
  const idx = text.indexOf("{", after);
  return idx === -1 ? -1 : idx + 1;
}

function hasSkipMarker(cls: ts.ClassDeclaration, sf: ts.SourceFile): boolean {
  return hasMarker(cls, sf, /@trails-typegen\s+skip(?!-)/);
}

function hasMarker(cls: ts.ClassDeclaration, sf: ts.SourceFile, pattern: RegExp): boolean {
  const ranges = ts.getLeadingCommentRanges(sf.text, cls.pos) ?? [];
  for (const r of ranges) {
    if (pattern.test(sf.text.slice(r.pos, r.end))) return true;
  }
  return false;
}

function readStaticAssignment(stmt: ts.Statement, info: ClassInfo): void {
  if (!ts.isExpressionStatement(stmt)) return;
  const expr = stmt.expression;
  if (
    ts.isCallExpression(expr) &&
    ts.isPropertyAccessExpression(expr.expression) &&
    expr.expression.expression.kind === ts.SyntaxKind.ThisKeyword &&
    expr.expression.name.text === "primaryAbstractClass"
  ) {
    info.abstract = true;
    return;
  }
  if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return;
  const left = expr.left;
  if (!ts.isPropertyAccessExpression(left)) return;
  if (left.expression.kind !== ts.SyntaxKind.ThisKeyword) return;
  readStaticValue(left.name.text, expr.right, info);
}

function readStaticValue(name: string, value: ts.Expression, info: ClassInfo): void {
  if (name === "tableName") {
    const literal = ts.isStringLiteralLikeNode(value);
    info.tableName = literal ? value.text : undefined;
    info.dynamicTableName = !literal;
  }
  if (name === "primaryKey")
    info.primaryKey = ts.isStringLiteralLikeNode(value) ? value.text : null;
  if (name === "abstractClass" && value.kind === ts.SyntaxKind.TrueKeyword) info.abstract = true;
}

/** @noRailsEquivalent PERMANENT */
export function dynamicSkippedAttributes(): SkippedAttributes {
  return { names: [], ancestors: [], dynamic: true };
}

function isSkipListName(name: ts.Node | undefined): boolean {
  const computed = name?.kind === ts.SyntaxKind.ComputedPropertyName;
  if (computed) return literalText((name as ts.ComputedPropertyName).expression) === SKIP_LIST;
  if (!name || !(ts.isStringLiteralLikeNode(name) || ts.isIdentifier(name))) return false;
  return name.text === SKIP_LIST;
}

function readDeclaredList(type: ts.TypeNode | undefined): SkippedAttributes | undefined {
  if (type?.kind !== ts.SyntaxKind.TupleType) return undefined;
  const names = (type as ts.TupleTypeNode).elements.map((element) => {
    const literal = ts.isLiteralTypeNode(element) ? element.literal : undefined;
    return literal && ts.isStringLiteralLikeNode(literal) ? literal.text : undefined;
  });
  if (!names.every((name) => name !== undefined)) return dynamicSkippedAttributes();
  return { names, ancestors: [], dynamic: false };
}

function readSkipMember(member: ts.ClassElement, info: ClassInfo, link: Link | undefined): void {
  const { name, modifiers } = member as Partial<ts.NamedMemberBase>;
  const has = (kind: ts.SyntaxKind): boolean => modifiers?.some((m) => m.kind === kind) ?? false;
  if (!isSkipListName(name) || !has(ts.SyntaxKind.StaticKeyword)) return;
  info.includedLists = info.includedLists.filter(({ at }) => at > member.pos);
  let value: ts.Expression | undefined;
  if (ts.isPropertyDeclaration(member)) {
    value = member.initializer;
    const declared = value ? undefined : readDeclaredList(member.type);
    if (declared || has(ts.SyntaxKind.DeclareKeyword)) {
      info.skipTimeZoneConversionForAttributes = declared;
      return;
    }
  } else if (member.kind === ts.SyntaxKind.GetAccessor) {
    const statements = (member as ts.GetAccessorDeclaration).body?.statements;
    const [only] = statements ?? [];
    if (statements?.length === 1 && only.kind === ts.SyntaxKind.ReturnStatement) {
      value = (only as ts.ReturnStatement).expression;
    }
  } else return;
  info.skipTimeZoneConversionForAttributes = value
    ? readSkippedAttributes(value, info, link)
    : dynamicSkippedAttributes();
}

type SkipListAccess = ts.PropertyAccessExpression | ts.ElementAccessExpression;

/** @noRailsEquivalent PERMANENT */
export function isAccess(node: ts.Node): node is SkipListAccess {
  return ts.isPropertyAccessExpression(node) || node.kind === ts.SyntaxKind.ElementAccessExpression;
}

/** @noRailsEquivalent PERMANENT */
export function accessName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  const key = (node as Partial<ts.ElementAccessExpression>).argumentExpression;
  return key && literalText(key);
}

const constantStrings = bySource(() => new Map<string, string | undefined>());
let importLink: Link | undefined;

function withLink<T>(link: Link | undefined, read: () => T): T {
  const previous = importLink;
  importLink = link;
  try {
    return read();
  } finally {
    importLink = previous;
  }
}

/** @noRailsEquivalent PERMANENT */
export function literalText(expression: ts.Expression): string | undefined {
  const key = unwrapped(expression);
  if (ts.isStringLiteralLikeNode(key)) return key.text;
  const member = ts.isPropertyAccessExpression(key) ? key.name : key;
  if (importLink && ts.isIdentifier(member) && isImported(member)) {
    const bound = importedBinding(member, importLink);
    const value = bound && constantDeclaration(valueFlow(bound.getSourceFile()).uses(bound))?.value;
    return value && ts.isStringLiteralLikeNode(value) ? value.text : undefined;
  }
  if (!ts.isIdentifier(key)) return undefined;
  const strings = constantStrings(key.getSourceFile());
  if (!strings.has(key.text)) {
    const value = constantDeclaration(
      namesIn(nodesIn(key.getSourceFile())).filter(({ text }) => text === key.text),
    )?.value;
    strings.set(key.text, value && ts.isStringLiteralLikeNode(value) ? value.text : undefined);
  }
  return strings.get(key.text);
}

/** @noRailsEquivalent PERMANENT */
export function isSkipList(node: ts.Node): node is SkipListAccess {
  return accessName(node) === SKIP_LIST;
}

type Wrapped =
  | ts.ParenthesizedExpression
  | ts.AsExpression
  | ts.TypeAssertion
  | ts.SatisfiesExpression
  | ts.NonNullExpression;
type Wrapped5 =
  | ts5.ParenthesizedExpression
  | ts5.AsExpression
  | ts5.TypeAssertion
  | ts5.SatisfiesExpression
  | ts5.NonNullExpression;

/** @noRailsEquivalent PERMANENT */
export function isWrapped(node: ts.Node): node is Wrapped;
/** @noRailsEquivalent PERMANENT */
export function isWrapped(node: ts.Node | ts5.Node): node is Wrapped | Wrapped5;
/** @noRailsEquivalent PERMANENT */
export function isWrapped({ kind }: { kind: number }): boolean {
  return (
    kind === ts.SyntaxKind.ParenthesizedExpression ||
    kind === ts.SyntaxKind.AsExpression ||
    kind === ts.SyntaxKind.TypeAssertionExpression ||
    kind === ts.SyntaxKind.SatisfiesExpression ||
    kind === ts.SyntaxKind.NonNullExpression
  );
}

/** @noRailsEquivalent PERMANENT */
export function unwrapped(node: ts.Expression): ts.Expression;
/** @noRailsEquivalent PERMANENT */
export function unwrapped(node: ts5.Expression): ts5.Expression;
/** @noRailsEquivalent PERMANENT */
export function unwrapped(node: ts.Expression | ts5.Expression): ts.Expression | ts5.Expression {
  while (isWrapped(node)) node = node.expression;
  return node;
}

/** @noRailsEquivalent PERMANENT */
export function wrapping(node: ts.Node): ts.Node {
  while (isWrapped(node.parent)) node = node.parent;
  return node;
}

/** @noRailsEquivalent PERMANENT */
export function isMemberName(node: ts.Node): boolean {
  const { parent } = node;
  const { name, propertyName, right } = parent as Partial<ts.BindingElement & ts.QualifiedName>;
  if (parent.kind === ts.SyntaxKind.BindingElement) return propertyName === node;
  if (parent.kind === ts.SyntaxKind.QualifiedName) return right === node;
  return name === node && /^(Prop|Method|[GS]etA|EnumM)/.test(ts.SyntaxKind[parent.kind]);
}

/** @noRailsEquivalent PERMANENT */
export function isBinding(node: ts.Identifier): boolean {
  const { kind } = node.parent;
  return (
    (node.parent as Partial<ts.BindingElement>).name === node &&
    !isMemberName(node) &&
    kind !== ts.SyntaxKind.ShorthandPropertyAssignment &&
    kind !== ts.SyntaxKind.ExportSpecifier
  );
}

/** @noRailsEquivalent PERMANENT */
export function nodesIn(root: ts.Node): ts.Node[] {
  const nodes: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.HeritageClause) return;
    nodes.push(node);
    node.forEachChild(visit);
  };
  visit(root);
  return nodes;
}

/** @noRailsEquivalent PERMANENT */
export function namesIn(nodes: readonly ts.Node[]): ts.Identifier[] {
  return nodes.filter(ts.isIdentifier).filter((node) => !isMemberName(node));
}

function isListValue(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  if (parent.kind === ts.SyntaxKind.ReturnStatement) {
    const getter = parent.parent.parent as ts.GetAccessorDeclaration;
    return getter.kind === ts.SyntaxKind.GetAccessor && isSkipListName(getter.name);
  }
  if (ts.isBinaryExpression(parent)) {
    const { left, operatorToken } = parent;
    const assigns = operatorToken.kind === ts.SyntaxKind.EqualsToken;
    return left !== node && assigns && isSkipList(unwrapped(left));
  }
  return (
    (ts.isPropertyDeclaration(parent) || ts.isPropertyAssignment(parent)) &&
    isSkipListName(parent.name)
  );
}

/** @noRailsEquivalent PERMANENT */
export const ASSIGNMENT = /^[^=!<>]*=$/;

/** @noRailsEquivalent PERMANENT */
export function isWritten(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  return ts.isBinaryExpression(parent)
    ? parent.left === node && ASSIGNMENT.test(parent.operatorToken.getText())
    : parent.kind === ts.SyntaxKind.DeleteExpression ||
        /^(\+\+|--)|(\+\+|--)$/.test(parent.getText());
}

function isRead(reference: ts.Node): boolean {
  const node = wrapping(reference);
  const { parent } = node;
  if (isAccess(parent)) {
    const outer = wrapping(parent).parent;
    const isCalled = ts.isCallExpression(outer) && unwrapped(outer.expression) === parent;
    const isTarget = ts.isArrayLiteralExpression(outer) || ts.isPropertyAssignment(outer);
    const isIndexed = !ts.isPropertyAccessExpression(parent) && (isCalled || isTarget);
    return !isIndexed && !isMutation(parent) && !isWritten(parent);
  }
  if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
    return accessName(parent.expression) === "concat" || isCopied(parent);
  }
  if (parent.kind === ts.SyntaxKind.ForOfStatement) {
    return (parent as ts.ForOfStatement).expression === node;
  }
  const { SpreadElement, TypeQuery, ExportSpecifier, ExportAssignment } = ts.SyntaxKind;
  const reads = [SpreadElement, TypeQuery, ExportSpecifier, ExportAssignment];
  return reads.includes(parent.kind) || isListValue(node);
}

/** @noRailsEquivalent PERMANENT */
export function isMutation(node: ts.Node): node is SkipListAccess {
  const name = accessName(node);
  if (name !== undefined && ARRAY_MUTATORS.has(name)) return true;
  const isKept = isSkipList(node) || (ts.isPropertyAccessExpression(node) && name !== "length");
  return isAccess(node) && !isKept && isWritten(node);
}

/** @noRailsEquivalent PERMANENT */
export function lastName(node: ts.Node | undefined): string | undefined {
  const { name, text } = (node ?? {}) as { name?: { text?: string }; text?: string };
  return name?.text ?? text;
}

/** @noRailsEquivalent PERMANENT */
export function mutatedArgument(node: ts.Node): ts.Expression | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  const { expression: callee, arguments: args } = node;
  const text = callee.getText();
  if (/^(Object\.(assign|defineProperty|defineProperties)|Reflect\.(set|\w+Property))$/.test(text))
    return args[0];
  if (!ts.isPropertyAccessExpression(callee) || !/^(call|apply|bind)$/.test(callee.name.text))
    return undefined;
  return ARRAY_MUTATORS.has(lastName(callee.expression) ?? "") ? args[0] : undefined;
}

function constantDeclaration(
  references: readonly ts.Identifier[],
): { value: ts.Expression; uses: ts.Identifier[] } | undefined {
  const [bound, ...others] = references.filter(isBinding);
  const declaration = bound?.parent as ts.VariableDeclaration | undefined;
  if (others.length > 0 || declaration?.kind !== ts.SyntaxKind.VariableDeclaration)
    return undefined;
  if (!declaration.initializer) return undefined;
  if (!/^const\b/.test(declaration.parent.getText())) return undefined;
  const uses = references.filter((node) => !isBinding(node));
  return { value: unwrapped(declaration.initializer), uses };
}

function importedBinding(name: ts.Identifier, link: Link): ts.Identifier | undefined {
  const target = link(name);
  const names = target ? namesIn(declarationsOf(target).flatMap(nodesIn)) : [];
  return names.find((n) => isBinding(n) && n.text === target?.name);
}

function readConstant(name: ts.Identifier, link: Link | undefined): ts.Expression | undefined {
  if (isImported(name)) {
    const bound = link && importedBinding(name, link);
    return bound && readConstant(bound, link);
  }
  const { value, uses } = constantDeclaration(valueFlow(name.getSourceFile()).uses(name)) ?? {};
  if (!value || !uses || ts.isStringLiteralLikeNode(value)) return value;
  const lists = uses.filter(isListValue).length;
  const shared =
    lists > 1 ||
    (lists === 1 &&
      uses.length > 1 &&
      readSkipListWrites(name.getSourceFile()).some(({ mutated }) => mutated));
  return !shared && uses.every(isRead) ? value : undefined;
}

function linkedNodes(
  sourceFile: ts.SourceFile,
  link?: Link,
): (node: ts.Node) => readonly ts.Node[] {
  const imports = sourceFile.statements.filter(ts.isImportDeclaration).flatMap(nodesIn);
  const imported = new Set(namesIn(imports).map(({ text }) => text));
  const isShared = (name: ts.Identifier): boolean =>
    /^[^A-Z]/.test(name.text) &&
    imported.has(name.text) &&
    !(ts.isCallExpression(name.parent) && name.parent.expression === name);
  const statements = sourceFile.statements.map((statement) => {
    const nodes = nodesIn(statement);
    const declared = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.flatMap(({ name }) => namesIn(nodesIn(name)))
      : [(statement as Partial<ts.FunctionDeclaration>).name];
    const names = new Set(namesIn(nodes).map(({ text }) => text));
    declared.push(...namesIn(nodes).filter(isShared));
    return { statement, nodes, names, declared: declared.flatMap((name) => name?.text ?? []) };
  });
  return (node) => {
    const linked = new Set(
      statements.filter(({ statement: { pos, end } }) => pos <= node.pos && node.end <= end),
    );
    for (const from of linked) {
      for (const to of statements) {
        const isLinked =
          from.declared.some((name) => to.names.has(name)) ||
          to.declared.some((name) => from.names.has(name));
        if (isLinked && !ts.isImportDeclaration(to.statement)) linked.add(to);
      }
    }
    const local = [...linked].flatMap(({ nodes }) => nodes);
    if (!link) return local;
    return [...new Set([...local, ...importedNodes(node, link, false)])];
  };
}

function isConstructed(type: ts.Node): boolean {
  let { parent } = type;
  const isParent = (kinds: RegExp): boolean => kinds.test(ts.SyntaxKind[parent.kind]);
  while (isParent(/^(Union|Intersection|Parenthesized)Type$/)) parent = parent.parent;
  return isParent(/^(TypeReference|ConstructorType|ConstructSignature)$/);
}

function isUnknown(node: ts.Node): boolean {
  const { parameters } = node as Partial<ts.FunctionDeclaration>;
  const isTry = node.kind === ts.SyntaxKind.TryStatement;
  if (parameters || isTry || lastName(node) === "arguments") return true;
  if (node.kind !== ts.SyntaxKind.ThisKeyword || enclosingMember(node)) return false;
  return !isAccess(node.parent) || isSkipList(node.parent);
}

function isClassName(receiver: ts.Node, flow: ReturnType<typeof valueFlow>): boolean {
  const { ThisKeyword, SuperKeyword } = ts.SyntaxKind;
  if (receiver.kind === SuperKeyword) return true;
  if (receiver.kind === ThisKeyword) return enclosingMember(receiver) !== undefined;
  let root = receiver;
  while (ts.isPropertyAccessExpression(root)) root = root.expression;
  const isClass = /^[A-Z]/.test(lastName(receiver) ?? "");
  return ts.isIdentifier(root) && !flow.isVariable(root) && isClass;
}

function readAssignedList(
  sources: readonly ts.Expression[],
  mentionsList: (source: ts.Node) => boolean,
): { value?: ts.Expression } | undefined {
  const properties = sources.flatMap((source) => {
    const literal = unwrapped(source);
    return ts.isObjectLiteralExpression(literal) ? [...literal.properties] : [undefined];
  }) as (ts.PropertyAssignment | undefined)[];
  const at = properties.map((property) => isSkipListName(property?.name)).lastIndexOf(true);
  const list = properties[at];
  const isKnown = properties.slice(at + 1).every((property) => lastName(property) !== undefined);
  if (isKnown)
    return list && { value: ts.isPropertyAssignment(list) ? list.initializer : undefined };
  return list || sources.some(mentionsList) ? {} : undefined;
}

function readDefinedList(
  call: ts.CallExpression,
  mentionsList: (source: ts.Node) => boolean,
): { value?: ts.Expression } | undefined {
  const [, key, value, receiver] = call.arguments;
  const callee = call.expression.getText();
  if (callee === "Object.defineProperties" && key) {
    const list = readAssignedList([key], mentionsList);
    return list && { value: propertyValue(list.value, "value") };
  }
  if (!key || literalText(key) !== SKIP_LIST) return undefined;
  if (callee === "Reflect.set") return { value: receiver ? undefined : value };
  if (!/^(Object|Reflect)\.defineProperty$/.test(callee)) return undefined;
  return { value: propertyValue(value, "value") };
}

function takenAs(id: ts.Identifier): ts.Identifier {
  const bound = holderOf(id) || isMemberName(id) ? undefined : bindingOf(id);
  const { propertyName = bound } = (bound?.parent ?? {}) as Partial<ts.BindingElement>;
  const taken = propertyName as ts.Identifier | undefined;
  return taken && isImported(taken) ? taken : id;
}

function isValue(id: ts.Identifier): boolean {
  if (id.parent.kind === ts.SyntaxKind.BindingElement) return false;
  if (isBinding(id) || (isMemberName(id) && !isImported(id))) return false;
  const used = wrapping(holderOf(id) ? id.parent : id).parent;
  if (/^(Import|Export)/.test(ts.SyntaxKind[used.kind])) return false;
  return (
    !ts.isCallExpression(used) || unwrapped(used.expression) !== (holderOf(id) ? id.parent : id)
  );
}

function reaches(
  from: ts.Node,
  name: string | undefined,
  nodes: readonly ts.Node[],
  link: Link | undefined,
): boolean {
  const targetOf = (used: ts.Identifier): string => {
    const id = takenAs(used);
    return (isImported(id) && link?.(id)?.name) || id.text;
  };
  const names = nodes.filter(ts.isIdentifier);
  if (names.some((id) => targetOf(id) === name && isValue(id))) return true;
  const reached = new Set([from]);
  for (const node of reached) {
    for (const used of nodesIn(node).filter(ts.isIdentifier)) {
      if (isBinding(used)) continue;
      const target = targetOf(used);
      if (target === name) return true;
      for (const other of nodes) if (isDeclaring(other, target)) reached.add(other);
    }
  }
  return false;
}

function isDeclaring(node: ts.Node, name: string): boolean {
  return /^(Function|Method|Variable|Class|Property)(Decl|Assign)/.test(ts.SyntaxKind[node.kind])
    ? lastName(node) === name
    : ts.isBinaryExpression(node) && isWritten(node.left) && lastName(node.left) === name;
}

function assignedNames(root: ts.Node): (string | undefined)[] {
  const targets = nodesIn(root).flatMap((node) => {
    if (ts.isBinaryExpression(node)) return isWritten(node.left) ? nodesIn(node.left) : [];
    const isLoop = /^For(Of|In)/.test(ts.SyntaxKind[node.kind]);
    return isLoop ? nodesIn((node as ts.ForOfStatement).initializer) : [];
  });
  return targets.filter(({ parent }) => !isAccess(parent)).map(lastName);
}

function otherArguments(
  receiver: ts.Node,
  nodes: readonly ts.Node[],
  link: Link | undefined,
): Set<ts.Node> {
  const others = new Set<ts.Node>();
  const parameter = ts.isIdentifier(receiver) ? bindingOf(receiver)?.parent : undefined;
  if (parameter?.kind !== ts.SyntaxKind.Parameter) return others;
  const fn = parameter.parent as ts.FunctionExpression;
  const { SpreadElement } = ts.SyntaxKind;
  const name = lastName(fn) ?? lastName(wrapping(fn).parent);
  if (reaches(fn, name, nodes, link)) return others;
  const defaults = namesIn(fn.parameters.flatMap(({ initializer: i }) => (i ? nodesIn(i) : [])));
  const isReassigned = assignedNames(fn).includes(receiver.getText());
  if ((parameter as ts.ParameterDeclaration).dotDotDotToken || isReassigned) return others;
  const parameters = fn.parameters.filter(({ name }) => name.getText() !== "this");
  const index = parameters.indexOf(parameter as ts.ParameterDeclaration);
  for (const call of nodes.filter(ts.isCallExpression)) {
    const callee = unwrapped(call.expression);
    const used = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
    if (!ts.isIdentifier(used) || (used !== callee && !isImported(used))) continue;
    const id = takenAs(used);
    const local = { sourceFile: id.getSourceFile(), name: id.text };
    const target = isImported(id) ? link?.(id) : local;
    if (target?.sourceFile !== fn.getSourceFile() || target.name !== name) continue;
    const spread = call.arguments.findIndex(({ kind }) => kind === SpreadElement);
    const passed = spread === -1 ? call.arguments : call.arguments.slice(0, spread);
    for (const [i, arg] of passed.entries()) {
      const own = new Set(parameters[i] && namesIn(nodesIn(parameters[i].name)).map(lastName));
      if (i === index || defaults.some(({ text }) => own.has(text))) continue;
      for (const node of nodesIn(arg)) others.add(node);
    }
  }
  return others;
}

/** @noRailsEquivalent PERMANENT */
export interface SkipListWrite {
  receiver: ts.Node;
  mutated: boolean;
  statement?: ts.Node;
  value?: ts.Expression;
}

/** @noRailsEquivalent PERMANENT */
export function readSkipListWrites(sourceFile: ts.SourceFile, link?: Link): SkipListWrite[] {
  return withLink(link, () => skipListWritesIn(sourceFile, link));
}

function skipListWritesIn(sourceFile: ts.SourceFile, link: Link | undefined): SkipListWrite[] {
  const writes: SkipListWrite[] = [];
  const linkedIn = bySource((file) => linkedNodes(file, link));
  const seenIn = bySource((_: object) => [false, true].map(() => new Map<unknown, Set<string>>()));
  const isChanged = (node: ts.Node, holder?: ts.Node): boolean =>
    flowFrom(node, link).isChangedLater(node, holder);
  const isReadOnly = (node: ts.Node): boolean => {
    const { parent } = node;
    return isSkipList(parent) && !isWritten(parent) && isRead(parent);
  };
  const add = (
    expression: ts.Expression,
    { mutated, statement, value }: Omit<SkipListWrite, "receiver">,
  ): void => {
    const receiver = unwrapped(expression);
    const flow = flowFrom(expression, link);
    writes.push({ receiver, mutated, statement, value });
    if (isClassName(receiver, valueFlow(sourceFile))) return;
    const { classes } = flow.reaching(expression, false, seenIn(flow)[+mutated]);
    if (!classes.some(({ node }) => isUnknown(node))) {
      for (const { node, instance } of classes) {
        if (node === receiver || instance || isReadOnly(node)) continue;
        writes.push({ receiver: node, mutated, value });
      }
      return;
    }
    const ids = new Set<string>();
    const linked = linkedIn(sourceFile)(expression);
    const others = otherArguments(receiver, linked, link);
    for (const node of linked) {
      if (others.has(node)) continue;
      const isThis = node.kind === ts.SyntaxKind.ThisKeyword;
      if (!isThis && !ts.isPropertyAccessExpression(node) && !ts.isIdentifier(node)) continue;
      if (node === receiver || isMemberName(node) || isReadOnly(node)) continue;
      if (node.parent.kind === ts.SyntaxKind.TypeReference && !isConstructed(node.parent)) continue;
      const text = node.getText();
      const id = `${node.getSourceFile().fileName}#${text}`;
      const isLoaded =
        ts.isPropertyAccessExpression(node) && isImported(node.name as ts.Identifier);
      if ((!isLoaded && !/^[\w$.]+$/.test(text)) || (!isThis && ids.has(id))) continue;
      ids.add(id);
      writes.push({ receiver: node, mutated, value });
    }
  };
  const mentionsList = (target: ts.Expression, source: ts.Node): boolean => {
    const flow = flowFrom(source, link);
    const targets = (): ts.Node[] => [
      unwrapped(target),
      ...flowFrom(target, link)
        .reaching(target)
        .classes.flatMap((c) => (c.instance ? [] : c.node)),
    ];
    return (
      link?.declares(source as ts.Expression, SKIP_LIST, targets) === true ||
      [...flow.reaching(source, true).nodes].some((node) =>
        isSkipList(node)
          ? !isClassName(node.expression, flow)
          : !ts.isPropertyDeclaration(node) &&
            isSkipListName((node as Partial<ts.PropertyAssignment>).name),
      )
    );
  };
  const visit = (node: ts.Node): void => {
    node.forEachChild(visit);
    if (ts.isCallExpression(node)) {
      const [target, ...sources] = node.arguments;
      if (!target) return;
      const mentions = (source: ts.Node): boolean => mentionsList(target, source);
      const list =
        node.expression.getText() === "Object.assign"
          ? readAssignedList(sources, mentions)
          : readDefinedList(node, mentions);
      if (list) add(target, { mutated: false, statement: node.parent, value: list.value });
      return;
    }
    if (
      node.kind === ts.SyntaxKind.BindingElement ||
      (ts.isObjectLiteralExpression(node.parent ?? node) && isWritten(node.parent))
    ) {
      const { name, propertyName, initializer } = node as ts.BindingElement;
      const holder = node.kind === ts.SyntaxKind.BindingElement ? name : (initializer ?? name);
      const taken = isSkipListName(propertyName ?? name) && isChanged(node, holder);
      if (taken) add(node as ts.Expression, { mutated: true });
      return;
    }
    if (!isSkipList(node)) return;
    let target: ts.Node = node;
    while (
      isWrapped(target.parent) ||
      (isAccess(target.parent) && target.parent.expression === target)
    ) {
      target = target.parent;
    }
    const write = target.parent;
    const assigned = writtenFrom(target) !== undefined;
    const access = unwrapped(target as ts.Expression);
    const called = ts.isCallExpression(write) && write.expression === target && isMutation(access);
    const isKept = (): boolean => (isRead(node) ? isListValue(node) : isChanged(node));
    if (!assigned && !called && !isKept()) return;
    const value =
      ts.isBinaryExpression(write) &&
      write.left === target &&
      target === node &&
      write.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ? write.right
        : undefined;
    const mutated = !assigned || target !== wrapping(node);
    add(node.expression, { mutated, statement: write.parent, value });
  };
  visit(sourceFile);
  return writes;
}

/** @noRailsEquivalent PERMANENT */
export const WRITES_SKIP_LIST = new RegExp(
  `${SKIP_LIST}|\\b(Object\\.(assign|define)|Reflect\\.(set|define))|\\[[^[\\],"'\`]+\\]`,
);

/** @noRailsEquivalent PERMANENT */
export function writtenIn(sourceFile: ts.SourceFile): (receiver: ts.Node) => boolean {
  let written: Set<number> | undefined;
  return (receiver) => {
    if (receiver.getSourceFile() !== sourceFile) return false;
    written ??= new Set(readSkipListWrites(sourceFile).map(({ receiver: { pos } }) => pos));
    return written.has(receiver.pos);
  };
}

function constantKey(sourceFile: ts.SourceFile, name: string): string {
  return `${sourceFile.fileName}#${name}`;
}

/** @noRailsEquivalent PERMANENT */
export function readChangedConstants(constants: ReadonlySet<string>, link: Link): string[] {
  const isChanged = (key: string): boolean => {
    const hash = key.lastIndexOf("#");
    const declared = link.sources.find(({ fileName }) => fileName === key.slice(0, hash));
    if (!declared) return false;
    const target = { sourceFile: declared.sourceFile, name: key.slice(hash + 1) };
    return usersOf(target, link).some((name) => {
      const sourceFile = name.getSourceFile();
      const node = holderOf(name) ? name.parent : name;
      const { name: holder } = node as Partial<ts.BindingElement>;
      const isTaken = node.kind === ts.SyntaxKind.BindingElement;
      if (isListValue(node))
        return readSkipListWrites(sourceFile, link).some(({ mutated }) => mutated);
      return (
        !isRead(node) && flowFrom(node, link).isChangedLater(node, isTaken ? holder : undefined)
      );
    });
  };
  return withLink(link, () => [...constants].filter(isChanged));
}

function readSkipAssignments(
  sourceFile: ts.SourceFile,
  out: readonly ClassInfo[],
  link: Link | undefined,
): void {
  const deferred = new Set<ClassInfo>();
  const include = (info: ClassInfo, before = Infinity): void => {
    for (const { at, value, receiver } of info.includedLists.filter(({ at }) => at <= before)) {
      if (!deferred.has(info))
        info.skipTimeZoneConversionForAttributes = value
          ? readSkippedAttributes(value, info, link, receiver)
          : dynamicSkippedAttributes();
      info.includedLists = info.includedLists.filter((list) => list.at !== at);
    }
  };
  if (!sourceFile.text.includes(SKIP_LIST)) return out.forEach((info) => include(info));
  for (const { receiver, mutated, statement, value } of readSkipListWrites(sourceFile)) {
    const info = receiverClassInfo(out, receiver);
    if (!info) continue;
    if (link && isIncludedList(value, constantKey(sourceFile, info.name), link)) continue;
    include(info, receiver.pos);
    if (mutated) {
      const own = info.skipTimeZoneConversionForAttributes;
      const inherited = receiver.kind === ts.SyntaxKind.SuperKeyword;
      if (inherited || !own) info.mutatesInheritedList = true;
      if (inherited && own) continue;
    }
    let scope = statement;
    while (scope && !(scope as Partial<ts.FunctionDeclaration>).parameters) scope = scope.parent;
    if (scope || !statement) deferred.add(info);
    const block = statement?.parent;
    const unconditional =
      statement !== undefined &&
      block !== undefined &&
      ts.isExpressionStatement(statement) &&
      (ts.isSourceFile(block) ||
        (ts.isClassStaticBlockDeclaration(block.parent) && block.parent.parent === info.classDecl));
    info.skipTimeZoneConversionForAttributes =
      value && unconditional && !deferred.has(info)
        ? readSkippedAttributes(value, info, link)
        : dynamicSkippedAttributes();
  }
  for (const info of out) include(info);
}

function receiverClassInfo(out: readonly ClassInfo[], receiver: ts.Node): ClassInfo | undefined {
  if (ts.isIdentifier(receiver)) return resolveLexicalClassInfo(out, receiver, receiver.text);
  if (receiver.kind !== ts.SyntaxKind.ThisKeyword && receiver.kind !== ts.SyntaxKind.SuperKeyword) {
    return undefined;
  }
  const cls = staticClass(receiver);
  return cls && out.find((info) => info.classDecl === cls);
}

function enclosingMember(receiver: ts.Node): ts.Node | undefined {
  let member = receiver;
  while (!ts.isClassDeclaration(member.parent)) {
    member = member.parent;
    if (
      ts.isSourceFile(member) ||
      ts.isFunctionDeclaration(member) ||
      ts.isFunctionExpression(member)
    ) {
      return undefined;
    }
  }
  return member;
}

/** @noRailsEquivalent PERMANENT */
export function staticClass(receiver: ts.Node): ts.ClassDeclaration | undefined {
  const member = enclosingMember(receiver);
  if (!member) return undefined;
  const isStatic =
    ts.isClassStaticBlockDeclaration(member) ||
    (member as Partial<ts.NamedMemberBase>).modifiers?.some(
      (m) => m.kind === ts.SyntaxKind.StaticKeyword,
    );
  return isStatic ? (member.parent as ts.ClassDeclaration) : undefined;
}

function readSkippedAttributes(
  value: ts.Expression,
  info: ClassInfo,
  link: Link | undefined,
  self = "this",
): SkippedAttributes {
  const out: SkippedAttributes = { names: [], ancestors: [], dynamic: false };
  const [parent] =
    info.classDecl.heritageClauses?.find((clause) => clause.token === ts.SyntaxKind.ExtendsKeyword)
      ?.types ?? [];
  const superclass =
    parent && ts.isExpressionWithTypeArguments(parent) ? parent.expression.getText() : undefined;
  const constants = new Set<string>();
  const readValue = (
    value: ts.Expression,
    read: (value: ts.Expression) => void,
    isShared = false,
  ): void => {
    const el = unwrapped(value);
    const member = ts.isPropertyAccessExpression(el) ? el.name : el;
    const isLinked = ts.isIdentifier(member) && isImported(member) && link?.(member);
    const name = isLinked ? member : el;
    if (!ts.isIdentifier(name)) return read(el);
    const id = constantKey(name.getSourceFile(), name.text);
    const constant = constants.has(id) ? undefined : readConstant(name, link);
    if (!constant) {
      out.dynamic = true;
      return;
    }
    const { parent } = wrapping(constant);
    const key = constantKey(parent.getSourceFile(), lastName(parent)!);
    (out.constants ??= []).push(key);
    if (isShared) (out.shares ??= []).push(key);
    constants.add(id);
    readValue(constant, read, isShared);
    constants.delete(id);
  };
  const readElement = (el: ts.Expression): void => {
    if (ts.isStringLiteralLikeNode(el)) out.names.push(el.text);
    else if (el.kind === ts.SyntaxKind.SpreadElement)
      readValue((el as ts.SpreadElement).expression, readList);
    else out.dynamic = true;
  };
  const readArgument = (arg: ts.Expression): void => {
    if (ts.isStringLiteralLikeNode(arg)) out.names.push(arg.text);
    else readList(arg);
  };
  const readList = (list: ts.Expression): void => {
    if (ts.isArrayLiteralExpression(list)) {
      for (const el of list.elements) readValue(el, readElement);
      return;
    }
    if (
      ts.isCallExpression(list) &&
      ts.isPropertyAccessExpression(list.expression) &&
      list.expression.name.text === "concat"
    ) {
      readValue(list.expression.expression, readList);
      for (const arg of list.arguments) readValue(arg, readArgument);
      return;
    }
    if (!isSkipList(list)) {
      out.dynamic = true;
      return;
    }
    const receiver = unwrapped(list.expression);
    const own = info.skipTimeZoneConversionForAttributes;
    const isSelf = [self, info.name].includes(receiver.getText());
    if (isSelf && own) {
      out.names.push(...own.names);
      out.ancestors.push(...own.ancestors);
      if (own.constants) (out.constants ??= []).push(...own.constants);
      out.dynamic ||= own.dynamic || constants.size > 0;
    } else if (
      isSelf ||
      receiver.kind === ts.SyntaxKind.SuperKeyword ||
      receiver.getText() === superclass
    ) {
      out.ancestors.push(SUPERCLASS);
    } else out.ancestors.push(receiver.getText());
  };
  readValue(value, readList, true);
  return out;
}

function parseSkipColumns(cls: ts.ClassDeclaration, sf: ts.SourceFile): Set<string> {
  const out = new Set<string>();
  const ranges = ts.getLeadingCommentRanges(sf.text, cls.pos) ?? [];
  for (const r of ranges) {
    const text = sf.text.slice(r.pos, r.end);
    const m = /@trails-typegen\s+skip-columns:\s*([^\n*]+)/.exec(text);
    if (m && m[1]) {
      for (const col of m[1].split(",")) {
        const trimmed = col.trim();
        if (trimmed) out.add(trimmed);
      }
    }
  }
  return out;
}

function recordExistingMember(m: ts.ClassElement, info: ClassInfo): void {
  const member = m as Partial<ts.NamedMemberBase>;
  let name: string | undefined;
  if (member.name) {
    if (ts.isIdentifier(member.name)) name = member.name.text;
    else if (ts.isStringLiteralLikeNode(member.name)) name = member.name.text;
  }
  if (!name) return;
  const modifiers = member.modifiers;
  const isStatic = modifiers?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword) ?? false;
  if (isStatic) info.existingStaticMembers.add(name);
  else info.existingMembers.add(name);
  const isTypeOnly = modifiers?.some(
    (mod) =>
      mod.kind === ts.SyntaxKind.DeclareKeyword || mod.kind === ts.SyntaxKind.AbstractKeyword,
  );
  if (!isStatic && !isTypeOnly) info.definedMembers.add(name);
  if (isStatic && (!ts.isPropertyDeclaration(m) || m.initializer))
    info.definedStaticMembers.add(name);
  const isPublic = !modifiers?.some(
    (mod) =>
      mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword,
  );
  if (isStatic && isPublic && ts.isMethodDeclaration(m)) {
    info.classMethods.set(name, [...(info.classMethods.get(name) ?? []), m]);
  }

  if (isStatic && name === "primaryKey") info.primaryKey = null;
  const { type } = m as { type?: ts.TypeNode };
  if (!isStatic && m.kind === ts.SyntaxKind.GetAccessor && type) {
    info.existingMemberTypes.set(name, type.getText());
  }
  if (!ts.isPropertyDeclaration(m)) return;
  if (isStatic && m.initializer) readStaticValue(name, m.initializer, info);
  if (!isStatic && m.type) info.existingMemberTypes.set(name, m.type.getText());
}

function readSerializeCall(call: ts.CallExpression): SerializeCall | null {
  const [nameArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return { kind: "serialize", name: nameArg.text };
}

type TypeText = (type: ts.Node, rename?: (name: ts.Identifier) => string | undefined) => string;

/** @noRailsEquivalent PERMANENT */
export function readCall(
  node: ts.Node,
  constantOf: ConstantOf,
  receiver = "this",
  typeText: TypeText = (type, rename) => qualifiedType(type, node.getSourceFile().fileName, rename),
): RuntimeCall | null {
  const call = ts.isExpressionStatement(node) ? node.expression : node;
  if (!ts.isCallExpression(call)) return null;
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  if (isExtendOf(callee.expression, receiver)) return readMacroCall(method, call, constantOf, true);
  if (unwrapped(callee.expression).getText() !== receiver) return null;

  switch (method) {
    case "attribute":
      return readAttributeCall(call);
    case "hasMany":
    case "hasAndBelongsToMany":
    case "belongsTo":
    case "hasOne":
      return readAssociationCall(method, call);
    case "hasSecurePassword":
      return readSecurePasswordCall(call);
    case "hasSecureToken":
      return readSecureTokenCall(call);
    case "store":
      return readStoreCall(call);
    case "storeAccessor":
      return readStoreAccessorCall(call);
    case "delegatedType":
      return readDelegatedTypeCall(call);
    case "acceptsNestedAttributesFor":
      return readNestedAttributesCall(call);
    case "scope":
      return readScopeCall(call, typeText);
    case "enum":
      return readEnumCall(call);
    case "aliasAttribute":
      return readAliasAttributeCall(call);
    case "serialize":
      return readSerializeCall(call);
    default:
      return readMacroCall(method, call, constantOf);
  }
}

function readAttributeCall(call: ts.CallExpression): AttributeCall | null {
  const [nameArg, typeArg, optsArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  if (!typeArg || !ts.isStringLiteralLikeNode(typeArg)) return null;
  return {
    kind: "attribute",
    name: nameArg.text,
    trailsType: typeArg.text,
    options: readRecordLiteral(optsArg),
  };
}

function readAliasAttributeCall(call: ts.CallExpression): AliasAttributeCall | null {
  const [newArg, oldArg] = call.arguments;
  if (!newArg || !ts.isStringLiteralLikeNode(newArg)) return null;
  if (!oldArg || !ts.isStringLiteralLikeNode(oldArg)) return null;
  return { kind: "aliasAttribute", name: newArg.text, target: oldArg.text };
}

function readAssociationCall(
  kind: AssociationKind,
  call: ts.CallExpression,
): AssociationCall | null {
  const [nameArg, optsArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  return {
    kind,
    name: nameArg.text,
    options: readRecordLiteral(optsArg),
  };
}

function readAttributeName(arg: ts.Expression | undefined, byDefault: string): string | null {
  if (!arg || isUndefined(arg)) return byDefault;
  return ts.isStringLiteralLikeNode(arg) ? arg.text : null;
}

function readSecurePasswordCall(call: ts.CallExpression): SecurePasswordCall | null {
  const [nameArg, optsArg] = call.arguments;
  const attribute = readAttributeName(nameArg, "password");
  if (attribute === null) return null;
  return { kind: "hasSecurePassword", attribute, resetToken: readResetToken(optsArg) };
}

function readResetToken(options: ts.Expression | undefined): SecurePasswordCall["resetToken"] {
  if (!options || isUndefined(options)) return "byDefault";
  if (!ts.isObjectLiteralExpression(options)) return null;
  if (!options.properties.every((p) => ts.isPropertyAssignment(p))) return null;
  const option = propertyValue(options, "resetToken");
  if (!option || option.kind === ts.SyntaxKind.TrueKeyword) return "byDefault";
  return ts.isObjectLiteralExpression(option) ? "withOptions" : null;
}

function readSecureTokenCall(call: ts.CallExpression): SecureTokenCall | null {
  const attribute = readAttributeName(call.arguments[0], "token");
  return attribute === null ? null : { kind: "hasSecureToken", attribute };
}

function readStringLiterals(args: readonly ts.Expression[]): string[] {
  return args.flatMap((arg) => {
    if (ts.isStringLiteralLikeNode(arg)) return [arg.text];
    return ts.isArrayLiteralExpression(arg) ? readStringLiterals([...arg.elements]) : [];
  });
}

function readAccessors(
  storeArg: ts.Expression | undefined,
  keys: readonly ts.Expression[],
  options: ts.Expression | undefined,
): StoreAccessorCall | null {
  if (!storeArg || !ts.isStringLiteralLikeNode(storeArg)) return null;
  const affix = (key: string, wrap: (name: string) => string): string | null => {
    const value = propertyValue(options, key);
    if (value?.kind === ts.SyntaxKind.TrueKeyword) return wrap(storeArg.text);
    const name = readNameOption(options, key);
    if (name === false) return null;
    return name == null ? "" : wrap(name);
  };
  const prefix = affix("prefix", (name) => `${name}_`);
  const suffix = affix("suffix", (name) => `_${name}`);
  if (prefix === null || suffix === null) return null;
  const accessors = readStringLiterals(keys).map((key) => `${prefix}${key}${suffix}`);
  return { kind: "storeAccessor", accessors };
}

function readStoreAccessorCall(call: ts.CallExpression): StoreAccessorCall | null {
  const [storeArg, ...rest] = call.arguments;
  const last = rest.at(-1);
  const options = last && ts.isObjectLiteralExpression(last) ? rest.pop() : undefined;
  return readAccessors(storeArg, rest, options);
}

function readStoreCall(call: ts.CallExpression): StoreAccessorCall | null {
  const [storeArg, options] = call.arguments;
  const accessors = propertyValue(options, "accessors");
  return accessors ? readAccessors(storeArg, [accessors], options) : null;
}

function readDelegatedTypeCall(call: ts.CallExpression): DelegatedTypeCall | null {
  const [roleArg, optsArg] = call.arguments;
  if (!roleArg || !ts.isStringLiteralLikeNode(roleArg)) return null;
  const types = propertyValue(optsArg, "types");
  const primaryKey = readNameOption(optsArg, "primaryKey");
  return {
    kind: "delegatedType",
    name: roleArg.text,
    types: types ? readStringLiterals([types]) : [],
    primaryKey: primaryKey === false ? null : (primaryKey ?? "id"),
  };
}

function readNestedAttributesCall(call: ts.CallExpression): NestedAttributesCall {
  return { kind: "acceptsNestedAttributesFor", names: readStringLiterals([...call.arguments]) };
}

function readScopeCall(call: ts.CallExpression, typeText: TypeText): ScopeCall | null {
  const [nameArg, fnArg] = call.arguments;
  if (!nameArg || !ts.isStringLiteralLikeNode(nameArg)) return null;
  if (!fnArg) return { kind: "scope", name: nameArg.text, paramsAfterThis: [] };
  if (!ts.isArrowFunction(fnArg) && !ts.isFunctionExpression(fnArg)) {
    return { kind: "scope", name: nameArg.text, paramsAfterThis: [] };
  }
  const { parameters: params, typeParameters } = fnArg;
  const types = typeParameters?.map((p) => typeText(p).replace(/^unknown$/, p.name.text));
  const annotated = fnArg.type && typeText(fnArg.type);
  const type = isKnown(annotated) ? annotated : undefined;
  const returns = type ? [{ type }] : readScopeReturns(fnArg, typeText);
  const isAsync = !fnArg.asteriskToken && !type && /^async\b/.test(fnArg.getText());
  const rest = params.length > 0 && params[0].name.getText() === "this" ? params.slice(1) : params;
  return {
    kind: "scope",
    name: nameArg.text,
    paramsAfterThis: rest.map((p) => renderScopeParam(p, typeText)),
    ...(types && { typeParameters: types }),
    returns,
    ...(isAsync && { isAsync }),
  };
}

type Text = string | undefined;
type ClassMember = ts.Node &
  Omit<ts.MethodDeclaration, keyof ts.Node> &
  Pick<ts.ParameterDeclaration, "initializer" | "questionToken">;

const MAX_CLASSES = 60;
const MAX_CLASS_DEPTH = 6;
const MAX_BASE_DEPTH = 20;
const MAX_OPEN_BASE_DEPTH = 3;
const MAX_OPEN_CLASSES = 60;
const OPEN_BASE_WEIGHT = 15;
const MAX_TEXT = 60_000;

interface LocalClass {
  own: Map<string, { type: string; isOptional: boolean; isHidden?: boolean }>;
  statics: Map<string, { type: string; isOptional: boolean; isHidden?: boolean }>;
  selves: string[];
  base?: string;
  baseInstance?: string;
  maker: string;
  isOpen: boolean;
  isOpenStatic: boolean;
}

function readScopeReturns(fn: FunctionLiteral, typeText: TypeText): ScopeReturn[] {
  const kinds = ts.SyntaxKind;
  const reading = new Set<ts.Node>();
  let isPartial = false;
  const typesRead = [
    new Map<ts.Node, string | undefined>(),
    new Map<ts.Node, string | undefined>(),
  ];
  const localNodes = nodesIn(fn);
  for (let node: ts.Node = fn; !ts.isSourceFile(node); node = node.parent)
    if (ts.isBlock(node)) localNodes.push(...node.statements);
  const ownTypes = [...new Set(localNodes)]
    .filter(({ kind }) => /^(Interface|TypeAlias|Class|Enum)(Decl|Expr)/.test(kinds[kind]))
    .map((node) => (node as ts.ClassDeclaration).name?.text);
  const isIn = (outer: ts.Node, node: ts.Node): boolean =>
    outer.pos <= node.pos &&
    node.end <= outer.end &&
    outer.getSourceFile() === node.getSourceFile();
  const parameterOf = (name: ts.Identifier): ts.Node | undefined => {
    type Scope = Partial<ts.FunctionDeclaration & ts.MappedTypeNode & ts.ConditionalTypeNode>;
    for (let node: ts.Node = name; node.parent; node = node.parent) {
      const { typeParameters = [], typeParameter, trueType, extendsType } = node.parent as Scope;
      const inferred = extendsType && trueType === node ? nodesIn(extendsType) : [];
      const found = [...typeParameters, ...inferred, typeParameter].find(
        (t) =>
          t?.kind === kinds.TypeParameter &&
          (t as ts.TypeParameterDeclaration).name.text === name.text,
      );
      if (found) return found;
    }
    return undefined;
  };
  const generics: ts.Node[] = [];
  const uniqueName = (t: ts.Node): string =>
    `__T${generics.includes(t) ? generics.indexOf(t) : generics.push(t) - 1}`;
  const known = (type: ts.Node): Text => {
    const nodes = nodesIn(type);
    const queries = nodes.filter(({ kind }) => kind === kinds.TypeQuery) as ts.TypeQueryNode[];
    const queried = namesIn(queries.flatMap(({ exprName }) => nodesIn(exprName)));
    const isOwn = (name: ts.Identifier): boolean =>
      !!bindingOf(name) && isIn(type, bindingOf(name)!);
    const isLocal = (name: ts.Identifier): boolean =>
      !isOwn(name) &&
      (name.text === "this" || (!!bindingOf(name) && !ts.isSourceFile(scopeOf(bindingOf(name)!))));
    if (nodes.some(({ kind }) => kind === kinds.ThisType)) return undefined;
    if (namesIn(nodes).some(({ text }) => ownTypes.includes(text))) return undefined;
    if (queried.some(isLocal)) return undefined;
    const text = typeText(type, (name) => {
      if (queried.includes(name) && isOwn(name)) return name.text;
      if (name.parent === type && type.kind === kinds.TypeParameter) return uniqueName(type);
      const found = ts.isTypeReferenceNode(name.parent) ? parameterOf(name) : undefined;
      if (!found || (found !== type && isIn(type, found)) || isIn(found.parent, fn))
        return undefined;
      return uniqueName(found);
    });
    if (!isKnown(text)) return undefined;
    return /^(Function|Constructor|Conditional)Type$/.test(kinds[type.kind]) ? `(${text})` : text;
  };
  const classes: LocalClass[] = [];
  const classKeys: string[] = [];
  const returnTypes = new Map<string, string>();
  type Instantiate = (call: ts.CallExpression, isThrough: boolean) => Text;
  const genericReturns = new Map<string, Instantiate>();
  const selves: ts.ClassDeclaration[] = [];
  const SELF = /\uE001(\d+)([TO])([IS])\uE001/;
  const selfOf = (node: ts.ClassDeclaration, kind: "T" | "O", isStatic: boolean): string => {
    if (!selves.includes(node)) selves.push(node);
    return `\uE001${selves.indexOf(node)}${kind}${isStatic ? "S" : "I"}\uE001`;
  };
  const CLASS = /\uE000([IS])(\d+)\uE000/g;
  const ONE_CLASS = /^\uE000([IS])(\d+)\uE000$/;
  const keyOf = (local: LocalClass): string =>
    JSON.stringify({ ...local, own: [...local.own], statics: [...local.statics] });
  const named = (local: LocalClass): number => {
    const key = keyOf(local);
    if (!classKeys.includes(key)) classes.push(local);
    return classKeys.includes(key) ? classKeys.indexOf(key) : classKeys.push(key) - 1;
  };
  const isOfClass = (type: string): boolean =>
    type.search(CLASS) >= 0 || SELF.test(type) || type.includes(" extends infer __B ? ");
  const mentions = (type: string, pattern: RegExp, seen = new Set<string>()): boolean =>
    pattern.test(type) ||
    [...type.matchAll(CLASS)].some(([, , i]) => {
      if (seen.has(i)) return false;
      seen.add(i);
      return mentions(classKeys[Number(i)], pattern, seen);
    });
  const holdsRelation = (type: Text): boolean => !!type && mentions(type, /\b__Relation\b/);
  const replaced = (type: string, generic: string, value: string): string => {
    const pattern = RegExp(SELF.test(generic) ? generic : `\\b${generic}\\b`);
    const self = SELF.exec(generic);
    const replace = (text: string): string => replaced(text, generic, value);
    const replaceAll = (fields: LocalClass["own"]): LocalClass["own"] =>
      new Map([...fields].map(([key, field]) => [key, { ...field, type: replace(field.type) }]));
    const text = type
      .replace(CLASS, (name, side, i) => {
        if (!mentions(name, pattern)) return name;
        if (self && classes[Number(i)].selves.includes(self[1] + self[2])) return name;
        const { own, statics, base, baseInstance, ...rest } = classes[Number(i)];
        const made = named({
          ...rest,
          own: replaceAll(own),
          statics: replaceAll(statics),
          base: base && replace(base),
          baseInstance: baseInstance && replace(baseInstance),
        });
        return `\uE000${side}${made}\uE000`;
      })
      .replace(RegExp(pattern, "g"), () => value);
    const returned = returnTypes.get(type);
    if (returned !== undefined && text !== type) returnTypes.set(text, replace(returned));
    const instantiate = genericReturns.get(type);
    if (instantiate && text !== type)
      genericReturns.set(text, (...args) => {
        const made = instantiate(...args);
        return made && replace(made);
      });
    return text;
  };
  const textOfClass = (side: string, i: number): string => {
    const { own, statics, base, baseInstance, maker, isOpen, isOpenStatic } = classes[i];
    const fields = [...(side === "I" ? own : statics)]
      .filter(([, { isHidden }]) => !isHidden)
      .map(([key, { type, isOptional }]) => `${key}${isOptional ? "?" : ""}: ${type}`);
    const index = (side === "I" ? isOpen : isOpenStatic) ? " & { [__key: string]: unknown }" : "";
    const made = `{ prototype: __J } & (${maker} (...args: any) => __J)`;
    const added = side === "S" ? `${index} & ${made}` : index;
    const from = side === "I" ? baseInstance : base;
    const keys = side === "I" ? "keyof __O" : 'keyof __O | "prototype"';
    const kept = `{ [__K in keyof __P as __K extends ${keys} ? never : __K]: __P[__K] } & __O`;
    const anyFunction = "(...args: any) => infer __R";
    const methods = `{ [__K in keyof __P & keyof __O as 0 extends 1 & __O[__K] ? never : __O[__K] extends ${anyFunction} ? __K : never]: __O[__K] extends ${anyFunction} ? (first?: any, ...args: any) => __R : never }`;
    const again = fields.some((field) => field.includes("=>"))
      ? `${methods} extends infer __M ? [keyof __M] extends [never] ? __O & __P : __O & __P & __M : never`
      : "__O & __P";
    const fitting = `__O extends Pick<__P, keyof __P & keyof __O> ? ${again} : `;
    const whole = `{ ${fields.join("; ")} }`;
    const text = from
      ? `(${whole} extends infer __O ? ${from} extends infer __P ? unknown extends __P ? any : (${side === "I" ? fitting : ""}${kept})${added} : never : never)`
      : `(${whole}${added})`;
    return side === "I" ? text : `(\uE000I${i}\uE000 extends infer __J ? ${text} : never)`;
  };
  const spelled = (type: string): string => {
    if (type.length > MAX_TEXT) return "any";
    const texts = new Map<string, string>();
    const uses = new Map<string, number>();
    const visit = (text: string): void => {
      for (const [name, side, i] of text.matchAll(CLASS)) {
        uses.set(name, (uses.get(name) ?? 0) + 1);
        if (texts.has(name) || texts.size > MAX_CLASSES) continue;
        texts.set(name, textOfClass(side, Number(i)));
        visit(texts.get(name)!);
      }
    };
    visit(type);
    if (texts.size > MAX_CLASSES) return "any";
    const isOpen = (name: string): boolean => mentions(name, /\b__T\d+\b/);
    const isBound = (name: string): boolean => uses.get(name)! > 1 && !isOpen(name);
    const groups: string[][] = [];
    const depths = new Map<string, number>();
    const depthOf = (text: string): number =>
      Math.max(
        0,
        ...[...text.matchAll(CLASS)].map(([name]) => {
          if (!depths.has(name)) {
            const depth = depthOf(texts.get(name)!);
            if (isBound(name)) (groups[depth] ??= []).push(name);
            depths.set(name, isBound(name) ? depth + 1 : depth);
          }
          return depths.get(name)!;
        }),
      );
    if (depthOf(type) > MAX_CLASS_DEPTH) return "any";
    const baseDepths = new Map<string, number>();
    const baseDepthOf = (text: string): number =>
      Math.max(
        0,
        ...[...text.matchAll(CLASS)].map(([name, side, i]) => {
          const { base, baseInstance } = classes[Number(i)];
          const own = (side === "I" ? baseInstance : base) ? 1 : 0;
          if (!baseDepths.has(name)) baseDepths.set(name, own + baseDepthOf(texts.get(name)!));
          return baseDepths.get(name)!;
        }),
      );
    const isAnyOpen = [...texts.keys()].some(isOpen);
    if (baseDepthOf(type) > (isAnyOpen ? MAX_OPEN_BASE_DEPTH : MAX_BASE_DEPTH)) return "any";
    const weights = new Map<string, number>();
    const weightOf = (text: string): number =>
      [...text.matchAll(CLASS)]
        .filter(([name]) => isOpen(name))
        .reduce((sum, [name, side, i]) => {
          const { base, baseInstance } = classes[Number(i)];
          const own = (side === "I" ? baseInstance : base) ? OPEN_BASE_WEIGHT : 1;
          if (!weights.has(name)) weights.set(name, own + weightOf(texts.get(name)!));
          return sum + weights.get(name)!;
        }, 0);
    if (weightOf(type) > MAX_OPEN_CLASSES) return "any";
    const spell = (text: string): string =>
      text.replace(CLASS, (name, side, i) =>
        isBound(name) ? `__${side}${i}` : spell(texts.get(name)!),
      );
    const bound = groups.flat();
    const inferring = (names: readonly string[], rest: string, values: string): string =>
      `(${values} extends [${names.map((name) => name.replace(CLASS, "infer __$1$2")).join(", ")}] ? ${rest} : never)`;
    const values = groups.reduce((text, names) => {
      const before = bound.slice(0, bound.indexOf(names[0]));
      const all = [...before, ...names.map((name) => texts.get(name)!)].map(spell).join(", ");
      return before.length > 0 ? inferring(before, `[${all}]`, text) : `[${all}]`;
    }, "");
    const whole = values ? inferring(bound, spell(type), values) : spell(type);
    return whole.length > MAX_TEXT ? "any" : whole.replace(RegExp(SELF, "g"), "any");
  };
  const unlessAny = (type: string, read: string): string =>
    `(${type} extends infer __F ? 0 extends 1 & __F ? any : ${read} : never)`;
  const taken = (pattern: string, type: Text, isInside = false): Text => {
    if (!type) return undefined;
    const read = (from: string): string => `(${from} extends ${pattern} ? __R : unknown)`;
    const isGuarded = isInside || isOfClass(type) || !holdsRelation(type);
    return isGuarded ? unlessAny(type, read("__F")) : read(type);
  };
  const returnOf = (type: Text, isInside?: boolean): Text =>
    taken("(...args: any) => infer __R", type, isInside);
  const relationOf = (klass: Text, returned: Text): Text =>
    returned && klass
      ? `(${returned} extends infer __R ? __R extends ${AR_RELATION}<any, infer __G extends boolean, any> ? ${isBaseType('InstanceType<__R["model"]>')} extends true ? ${klass} extends { prototype: infer __P extends ${AR_BASE} } ? ${AR_RELATION}<__P, __G> : __R : __R : __R : never)`
      : returned;
  const wrap = (generic: string, type: string | undefined): string | undefined =>
    type && `${generic}<${type}>`;
  const typeOfName = (name: ts.Identifier, isThrough: boolean): string | undefined => {
    if (isUndefined(name)) return "undefined";
    if (name.text === "arguments") return undefined;
    const binding = bindingOf(name);
    if (!binding || ts.isSourceFile(scopeOf(binding))) {
      const type = known(name)?.replace(/^/, "typeof ");
      if (type || !binding) return type;
    }
    const declared = binding.parent;
    if (ts.isFunctionDeclaration(declared)) return typeOfFunction(declared, isThrough);
    if (ts.isClassDeclaration(declared)) return typeOfClass(declared);
    const returns = readName(name);
    return returns && combined(returns, isThrough);
  };
  const functionAround = (node: ts.Node): ts.Node => {
    while (!isFunction(node) && !ts.isSourceFile(node)) node = node.parent;
    return node;
  };
  const writeOf = (target: ts.Node): ts.Node | undefined => {
    const node = wrapping(target);
    const { parent } = node;
    const kind = kinds[parent.kind];
    if (ts.isBinaryExpression(parent))
      return isWritten(target) ? (writeOf(parent) ?? parent) : undefined;
    if (/^(Pre|Post)fix/.test(kind)) return isWritten(target) ? parent : undefined;
    const isTarget = (parent as Partial<ts.PropertyAssignment>).initializer === node;
    if (/^For(Of|In)/.test(kind)) return isTarget ? parent : undefined;
    const isPattern = /^(ArrayLiteral|ObjectLiteral|Spread|Shorthand)/.test(kind);
    return isPattern || (ts.isPropertyAssignment(parent) && isTarget) ? writeOf(parent) : undefined;
  };
  const writesBefore = (use: ts.Identifier, binding: ts.Identifier): ts.Identifier[] => {
    const isDirect = (write: ts.Node): boolean => functionAround(write) === functionAround(use);
    const isRepeated = (write: ts.Node): boolean => {
      let loop: ts.Node = use;
      while (!isFunction(loop) && !ts.isSourceFile(loop)) {
        loop = loop.parent;
        if (/^(For|While|Do)/.test(kinds[loop.kind]) && isIn(loop, write)) return true;
      }
      return false;
    };
    const writes = namesIn(nodesIn(scopeOf(binding)))
      .filter(({ text }) => text === binding.text)
      .filter((name) => name === binding || (writeOf(name) && bindingOf(name) === binding));
    const isCertain = (write: ts.Identifier): boolean => {
      const written = write === binding ? ownerOf(write).parent : wrapping(writeOf(write)!);
      const statement = written.parent;
      const isStatement = ts.isExpressionStatement(statement) || ts.isVariableStatement(statement);
      const isBefore = statement.end <= use.pos && isIn(statement.parent, use);
      const isInBlock = !!(statement.parent as Partial<ts.Block>).statements;
      return isDirect(write) && isStatement && isInBlock && isBefore;
    };
    const last = writes.filter(isCertain).at(-1);
    return writes.filter((write) => {
      if (write === last || !isDirect(write)) return true;
      if (write.pos < (last?.pos ?? 0)) return false;
      return (writeOf(write) ?? write).end <= use.pos || isRepeated(write);
    });
  };
  const readName = (name: ts.Identifier): ScopeReturn[] | undefined => {
    const binding = bindingOf(name);
    if (!binding || (ts.isSourceFile(scopeOf(binding)) && known(name))) return undefined;
    const owner = ownerOf(binding) as ts.VariableDeclaration | ts.ParameterDeclaration;
    if (owner.kind !== kinds.Parameter && owner.kind !== kinds.VariableDeclaration)
      return undefined;
    const isSame = (other: ts.Identifier): boolean =>
      other.text === name.text && isBinding(other) && scopeOf(other) === scopeOf(binding);
    if (namesIn(nodesIn(scopeOf(binding))).filter(isSame).length > 1) return undefined;
    const isTyped = owner.name === binding && owner.type;
    return (isTyped ? [binding] : writesBefore(name, binding)).flatMap((target) => {
      if (reading.has(target)) return repeated();
      reading.add(target);
      const { parent } = wrapping(target);
      const { left, right, operatorToken } = parent as ts.BinaryExpression;
      const isPlain = operatorToken?.getText() === "=" && writeOf(left) === parent;
      const isInitial = target === binding && !isTyped && owner.kind === kinds.VariableDeclaration;
      const value = isPlain ? right : isInitial && owner.name === binding && owner.initializer;
      const [type, through] = value ? [] : [landedIn(target, false), landedIn(target, true)];
      const returns = value ? read(value) : [{ type, ...(through !== type && { through }) }];
      reading.delete(target);
      return returns;
    });
  };
  const repeated = (): [] => {
    isPartial = true;
    return [];
  };
  const unread = (): undefined => {
    isPartial = true;
    return undefined;
  };
  const iterated = (type: Text): Text => taken("Iterable<infer __R>", type);
  const at = (type: Text, key: string | number, absent = "unknown"): Text => {
    const isName = /^"/.test(`${key}`);
    const item = "__L extends Iterable<infer __R> ? __R : unknown";
    const untyped = `unknown extends __K ? string extends keyof __L ? __L[string & keyof __L] : ${item} : `;
    const numbered = "__K extends number ? `${__K}` extends keyof __L ? __L[`${__K}`] : ";
    return (
      type &&
      `([${key}, ${type}] extends [infer __K, infer __L] ? 0 extends 1 & __L ? any : ${isName ? "" : untyped}__K extends keyof __L ? __L[__K] : ${isName ? "" : `${numbered}${item} : `}__K extends string ? ${absent} : ${item} : never)`
    );
  };
  const landedIn = (target: ts.Node, isThrough: boolean): string | undefined => {
    const node = wrapping(target);
    const { parent } = node;
    const { initializer, type: annotated, questionToken } = parent as ts.ParameterDeclaration;
    if (parent.kind === kinds.Parameter || parent.kind === kinds.VariableDeclaration) {
      const text = annotated && (isInClass(parent) ? typed : known)(annotated);
      if (annotated) return text && questionToken ? `(${text} | undefined)` : text;
      const isParameter = parent.kind === kinds.Parameter;
      const byDefault = initializer && widen(typeOf(initializer, isThrough));
      if (initializer)
        return isParameter && /^(null|undefined)$/.test(byDefault ?? "") ? undefined : byDefault;
      if (isParameter || parent.parent.kind === kinds.CatchClause) return undefined;
      const loop = parent.parent.parent;
      return /^For(Of|In)/.test(kinds[loop.kind]) ? looped(loop) : "undefined";
    }
    if (/^For(Of|In)/.test(kinds[parent.kind])) return looped(parent);
    if (/^(Pre|Post)fix/.test(kinds[parent.kind])) return typeOf(parent as ts.Expression);
    if (ts.isBinaryExpression(parent)) {
      if (writeOf(node) === parent) return typeOf(parent, isThrough);
      return defaulted(landedIn(parent, isThrough), parent.right, isThrough);
    }
    const item = ts.isArrayLiteralExpression(parent) ? node : (parent as ts.BindingElement);
    const { propertyName, name, dotDotDotToken } = item as ts.BindingElement;
    const pattern = item.parent as ts.ArrayBindingPattern;
    const { objectAssignmentInitializer } = item as Partial<ts.ShorthandPropertyAssignment>;
    const byDefault =
      objectAssignmentInitializer ?? ((propertyName ?? name === node) ? initializer : undefined);
    const isRest = !!dotDotDotToken || /^Spread/.test(kinds[item.kind]);
    const whole = landedIn(pattern, isThrough);
    if (/^Array/.test(kinds[pattern.kind])) {
      const { initializer: list } = pattern.parent as Partial<ts.VariableDeclaration>;
      const index = [...pattern.elements].indexOf(item as ts.BindingElement);
      const values = list && unwrapped(list);
      const value =
        values && ts.isArrayLiteralExpression(values) ? values.elements[index] : undefined;
      if (value && !isRest) return defaulted(typeOf(value, isThrough), byDefault, isThrough);
      const taken = isRest ? iterated(whole)?.replace(/$/, "[]") : at(whole, index);
      return defaulted(taken, byDefault, isThrough);
    }
    const { properties } = pattern as ts.Node as ts.ObjectLiteralExpression;
    const items = [...(pattern.elements ?? properties)] as ts.BindingElement[];
    const omitted = items
      .filter((other) => other !== item)
      .map((o) => JSON.stringify(textOfName(o.propertyName ?? o.name)));
    if (isRest) return whole && `Omit<${whole}, ${omitted.join(" | ") || "never"}>`;
    const text = textOfName(propertyName ?? name);
    const type = whole && text !== undefined ? propertyOf(whole, text) : undefined;
    return defaulted(type, byDefault, isThrough);
  };
  const looped = (loop: ts.Node): string | undefined =>
    loop.kind === kinds.ForInStatement
      ? "string"
      : iterated(typeOf((loop as ts.ForOfStatement).expression));
  const defaulted = (type: Text, value: ts.Expression | undefined, isThrough: boolean): Text => {
    const byDefault = value && typeOf(value, isThrough);
    if (!value || !type) return type;
    return byDefault && `(Exclude<${type}, undefined> | ${byDefault})`;
  };
  const widen = (type: Text): Text => type?.replace(/^(true|false)$/, "boolean");
  const textOfName = (name: ts.Node | undefined): string | undefined => {
    const { expression, text } = (name ?? {}) as Partial<ts.ComputedPropertyName & ts.Identifier>;
    return expression ? literalText(expression) : text;
  };
  const combined = (returns: ScopeReturn[], isThrough: boolean): string | undefined => {
    const types = returns.map(({ type, through }) => (isThrough ? (through ?? type) : type));
    if (types.length < 2) return returns.length > 0 ? types[0] : "never";
    return types.every((type) => type) ? `(${types.join(" | ")})` : undefined;
  };
  const typeOfBinary = (node: ts.BinaryExpression, isThrough: boolean): string | undefined => {
    const operator = node.operatorToken.getText().replace(/(?<=^[^=!<>]+|^<<|^>>>?)=$/, "");
    if (/^(&&|\|\||\?\?)$/.test(operator)) return combined(read(node), isThrough);
    if (/^([<>]=?|[=!]==?|in|instanceof)$/.test(operator)) return "boolean";
    if (/^[,=]$/.test(operator)) return typeOf(node.right, isThrough);
    const [left, right] = [typeOf(node.left), typeOf(node.right, isThrough)];
    const types =
      left === "never" ? [right, right] : right === "never" ? [left, left] : [left, right];
    if (operator === "+" && types.some((type) => type !== "number"))
      return types.includes("string") ? "string" : sum(types);
    if (!/^([-+/%&|^]|\*\*?|<<|>>>?)$/.test(operator)) return undefined;
    return types.includes("number") ? "number" : numeric(types[0] ?? types[1]);
  };
  const sum = ([left = "unknown", right = "unknown"]: (string | undefined)[]): string =>
    `([${left}, ${right}] extends [infer __A, infer __B] ? true extends (unknown extends __A ? false : [__A] extends [string] ? true : false) | (unknown extends __B ? false : [__B] extends [string] ? true : false) ? string : unknown extends __A | __B ? string | number | bigint : [__A, __B] extends [number, number] ? number : [__A, __B] extends [bigint, bigint] ? bigint : string | number | bigint : never)`;
  const numeric = (type = "unknown"): string =>
    type === "number"
      ? type
      : `(NonNullable<${type}> extends infer __T ? __T extends number ? number : __T extends bigint ? bigint : number | bigint : never)`;
  const isAsync = (node: ts.Node): boolean =>
    !!(node as ts.MethodDeclaration).modifiers?.some((m) => m.kind === kinds.AsyncKeyword);
  const returnedBy = (node: ts.Node, isThrough: boolean): string | undefined => {
    const { type, asteriskToken } = node as ts.FunctionDeclaration;
    if (type?.kind === kinds.ThisType) return typeOfThis(node);
    if (type?.kind === kinds.TypePredicate)
      return /^asserts\b/.test(type.getText()) ? "undefined" : "boolean";
    const annotated = type && known(type);
    if (type && (isInClass(node) || typed(type) === "any")) return typed(type);
    if (annotated || (type && asteriskToken)) return annotated;
    if (reading.has(node)) return asteriskToken ? unread() : combined(repeated(), isThrough);
    reading.add(node);
    const returned = combined(returnsIn(node as FunctionLiteral), isThrough);
    const yielded = asteriskToken && yieldedBy(node, isThrough);
    reading.delete(node);
    if (yielded)
      return isAsync(node)
        ? `AsyncGenerator<${yielded}, Awaited<${returned ?? "unknown"}>, unknown>`
        : `Generator<${yielded}, ${returned ?? "unknown"}, unknown>`;
    return isAsync(node) ? `Promise<Awaited<${returned ?? "unknown"}>>` : returned;
  };
  const yieldedBy = (node: ts.Node, isThrough: boolean): string => {
    const types: string[] = [];
    const visit = (child: ts.Node): void => {
      if (isFunction(child) || isClass(child)) return;
      child.forEachChild(visit);
      if (child.kind !== kinds.YieldExpression) return;
      const { expression, asteriskToken } = child as ts.YieldExpression;
      const type = expression ? widen(typeOf(expression, isThrough)) : "undefined";
      const items = isAsync(node)
        ? taken("AsyncIterable<infer __R> | Iterable<infer __R>", type)
        : iterated(type);
      const item = (asteriskToken ? items : type) ?? "unknown";
      types.push(isAsync(node) ? `Awaited<${item}>` : item);
    };
    (node as ts.FunctionDeclaration).body?.forEachChild(visit);
    return [...new Set(types)].join(" | ") || "never";
  };
  const typeOfFunction = (node: ts.Node, isThrough: boolean): string => {
    const generics = (node as ts.FunctionDeclaration).typeParameters?.map(known) ?? [];
    if (!generics.every((text) => text)) return "((...args: any) => unknown)";
    const open = generics.length > 0 ? `<${generics.join(", ")}>` : "";
    const returned = returnedBy(node, isThrough) ?? "unknown";
    const text = `(${open}(...args: any) => ${returned})`;
    if (!open) returnTypes.set(text, returned);
    else
      genericReturns.set(text, (...args) => instantiated(node as ts.FunctionDeclaration, ...args));
    return text;
  };
  const isClass = ({ kind }: ts.Node): boolean =>
    kind === kinds.ClassDeclaration || kind === kinds.ClassExpression;
  const isInClass = (node: ts.Node): boolean => {
    while (node !== fn && node.parent && !isClass(node)) node = node.parent;
    return node !== fn && isClass(node);
  };
  const typed = (type: ts.Node): Text => (type.kind === kinds.AnyKeyword ? "any" : known(type));
  const isModified = (node: ts.Node, modifier: RegExp): boolean =>
    !!(node as ts.MethodDeclaration).modifiers?.some((m) => modifier.test(m.getText()));
  const baseOf = ({
    heritageClauses,
  }: ts.ClassDeclaration): ts.ExpressionWithTypeArguments | undefined => {
    const clause = heritageClauses?.find(({ token }) => token === kinds.ExtendsKeyword);
    return clause?.types[0] as ts.ExpressionWithTypeArguments | undefined;
  };
  const instanceOf = (
    klass: string,
    { typeArguments }: Partial<ts.ExpressionWithTypeArguments>,
  ): string => {
    if (ONE_CLASS.test(klass)) return klass.replace("S", "I");
    const made = "(__B extends abstract new (...args: any) => infer __R ? __R : unknown)";
    const first = typeArguments
      ? made
      : `__B extends { prototype: infer __R } ? 0 extends 1 & __R ? ${made} : __R : ${made}`;
    return `(${klass} extends infer __B ? 0 extends 1 & __B ? any : ${first} : never)`;
  };
  const typeOfBase = (base: ts.ExpressionWithTypeArguments): Text => {
    const cls = classNamed(base.expression);
    if (cls?.typeParameters) return typeOfClass(cls, base);
    const type = typeOf(base.expression);
    if (!base.typeArguments) return type;
    const given = base.typeArguments.map(typed);
    const isRead = type?.startsWith("typeof ") && given.every((text) => text);
    return isRead ? `${type}<${given.join(", ")}>` : undefined;
  };
  const membersOf = (
    { members }: ts.ClassDeclaration,
    isStatic: boolean,
  ): Map<string | undefined, ClassMember[]> => {
    const named = new Map<string | undefined, ClassMember[]>();
    const declared = members.flatMap((member): readonly ts.Node[] =>
      member.kind === kinds.Constructor
        ? (member as ts.ConstructorDeclaration).parameters.filter((parameter) =>
            isModified(parameter, /^(public|private|protected|readonly|override)$/),
          )
        : [member],
    ) as ClassMember[];
    for (const member of declared) {
      if (!member.name || isModified(member, /^static$/) !== isStatic) continue;
      const text = textOfName(member.name);
      const symbol = /^\[Symbol\.\w+\]$/.exec(member.name.getText())?.[0];
      const key = text === undefined ? symbol : JSON.stringify(text);
      named.set(key, [...(named.get(key) ?? []), member]);
    }
    return named;
  };
  const isPossible = ({ postfixToken, questionToken }: ClassMember): boolean =>
    (postfixToken ?? questionToken)?.kind === kinds.QuestionToken;
  const typeOfMember = (declared: ClassMember[]): Text => {
    const [member] = declared;
    const getter = declared.find(({ kind }) => kind === kinds.GetAccessor);
    if (getter) return returnedBy(getter, false);
    const { name, type: annotation } =
      member.kind === kinds.SetAccessor ? member.parameters[0] : member;
    if (annotation && !isFunction(member)) return typed(annotation);
    if (/^(Parameter|SetAccessor)$/.test(kinds[member.kind]))
      return annotation ? typed(annotation) : landedIn(name, false);
    if (isFunction(member)) {
      const overloads = declared.filter(({ body }) => !body);
      const read = (overloads.length > 0 ? overloads : declared).map((m) =>
        typeOfFunction(m, false),
      );
      return new Set(read).size === 1 ? read[0] : undefined;
    }
    if (reading.has(member)) return unread();
    reading.add(member);
    const type = member.initializer ? widen(typeOf(member.initializer)) : typeOfAssigned(member);
    reading.delete(member);
    return type;
  };
  const typeOfAssigned = (member: ClassMember): Text => {
    const name = textOfName(member.name);
    const { members } = member.parent as ts.ClassDeclaration;
    const isStatic = isModified(member, /^static$/);
    const written = (node: ts.Node): ts.Expression | undefined => {
      const { left, right, operatorToken } = node as ts.BinaryExpression;
      const isPlain = ts.isBinaryExpression(node) && operatorToken.kind === kinds.EqualsToken;
      return isPlain && isAccess(left) && isOwnName(left) ? right : undefined;
    };
    const isOwnName = (node: ts.Node): boolean =>
      isAccess(node) && node.expression.kind === kinds.ThisKeyword && accessName(node) === name;
    type State = ReadonlySet<ts.Node | undefined>;
    const exits: State[] = [];
    const either = (...states: State[]): State => new Set(states.flatMap((state) => [...state]));
    const writes: ts.Node[] = [];
    type Target = { labels: string[]; isLoop: boolean; breaks: State[]; continues: State[] };
    const targets: Target[] = [];
    const isOptionalChain = (node: ts.Node): boolean =>
      !!(node as Partial<ts.PropertyAccessExpression>).questionDotToken ||
      ((isAccess(node) || ts.isCallExpression(node) || node.kind === kinds.NonNullExpression) &&
        isOptionalChain((node as ts.PropertyAccessExpression).expression));
    const assign = (value: ts.Node): State => {
      writes.push(value);
      return new Set([value]);
    };
    const inOrder = (node: ts.Node, state: State): State => {
      node.forEachChild((child) => {
        state = after(child, state);
      });
      return state;
    };
    const jumpTo = (node: ts.BreakStatement, state: State): State => {
      const isBreak = node.kind === kinds.BreakStatement;
      const target = [...targets]
        .reverse()
        .find(({ labels, isLoop }) =>
          node.label
            ? labels.includes(node.label.text)
            : isLoop || (isBreak && labels.length === 0),
        );
      (isBreak ? target?.breaks : target?.continues)?.push(state);
      return new Set();
    };
    const within = (target: Target, read: () => State): State => {
      targets.push(target);
      const end = read();
      targets.pop();
      return either(end, ...target.breaks);
    };
    const labelsOf = ({ parent }: ts.Node): string[] =>
      parent?.kind === kinds.LabeledStatement
        ? [(parent as ts.LabeledStatement).label.text, ...labelsOf(parent)]
        : [];
    const afterLoop = (node: ts.ForStatement, state: State): State => {
      const { initializer, condition, incrementor, statement } = node;
      const { expression } = node as ts.Node as ts.WhileStatement;
      const isEach = /^For(In|Of)Statement$/.test(kinds[node.kind]);
      const test = isEach ? undefined : (condition ?? expression);
      const isEndless = !isEach && (!test || test.kind === kinds.TrueKeyword);
      const read = (child: ts.Node | undefined, from: State): State =>
        child ? after(child, from) : from;
      const target: Target = { labels: labelsOf(node), isLoop: true, breaks: [], continues: [] };
      return within(target, () => {
        const start = read(isEach ? expression : initializer, state);
        const isDo = kinds[node.kind] === "DoStatement";
        let tested: State = new Set();
        for (let head = start, pass = 0; pass < 2; pass++) {
          if (!isDo) tested = read(test, head);
          const body = after(
            statement,
            isEach ? after(initializer!, tested) : isDo ? head : tested,
          );
          const end = read(incrementor, either(body, ...target.continues));
          if (isDo) tested = read(test, end);
          head = either(start, isDo ? tested : end);
        }
        return isEndless ? new Set() : tested;
      });
    };
    const afterSwitch = (node: ts.SwitchStatement, state: State): State => {
      const { clauses } = node.caseBlock;
      const target: Target = { labels: [], isLoop: false, breaks: [], continues: [] };
      let tested = after(node.expression, state);
      const jumps = [exits, ...targets.flatMap(({ breaks, continues }) => [breaks, continues])];
      const held = jumps.map(({ length }) => length);
      const matched = within(target, () => {
        let end: State = new Set();
        for (const clause of clauses) {
          if (clause.kind === kinds.CaseClause) tested = after(clause.expression, tested);
          end = clause.statements.reduce((from, child) => after(child, from), either(tested, end));
        }
        return end;
      });
      if (clauses.some(({ kind }) => kind === kinds.DefaultClause)) return matched;
      const left = either(matched, ...jumps.flatMap((states, i) => states.slice(held[i])));
      const isUnsetOnly = tested.has(undefined) && left.size > 0 && !left.has(undefined);
      return isUnsetOnly ? either(matched, new Set([node])) : either(matched, tested);
    };
    const afterTry = (node: ts.TryStatement, state: State): State => {
      const { tryBlock, catchClause, finallyBlock } = node;
      const jumps = [exits, ...targets.flatMap(({ breaks, continues }) => [breaks, continues])];
      const held = jumps.map(({ length }) => length);
      const before = writes.length;
      const tried = after(tryBlock, state);
      const thrown = either(state, new Set(writes.slice(before)));
      const end = catchClause ? either(tried, after(catchClause, thrown)) : tried;
      if (!finallyBlock) return end;
      const left = jumps.map((states, i) => either(...states.splice(held[i])));
      after(finallyBlock, either(state, new Set(writes.slice(before))));
      left.forEach((from, i) => jumps[i].push(after(finallyBlock, from)));
      return after(finallyBlock, end);
    };
    const after = (node: ts.Node, state: State): State => {
      if (state.size === 0 || isFunction(node) || isClass(node)) return state;
      const value = written(node);
      if (value) return after(value, state).size > 0 ? assign(value) : new Set();
      if (isOwnName(node) && writeOf(node)) return assign(node);
      if (isOptionalChain(node)) return either(state, inOrder(node, state));
      const callee = ts.isCallExpression(node) ? unwrapped(node.expression) : undefined;
      const hidden =
        callee && isFunction(callee) && nodesIn(callee).find((n) => isOwnName(n) && writeOf(n));
      if (hidden) return assign(hidden);
      const { left, operatorToken } = node as ts.BinaryExpression;
      if (ts.isBinaryExpression(node) && /^(&&|\|\||\?\?)/.test(operatorToken.getText())) {
        const read = after(left, state);
        return either(read, after(node.right, read));
      }
      switch (node.kind) {
        case kinds.BindingElement:
          return either(state, inOrder(node, state));
        case kinds.ReturnStatement:
          exits.push(inOrder(node, state));
          return new Set();
        case kinds.ThrowStatement:
          inOrder(node, state);
          return new Set();
        case kinds.BreakStatement:
        case kinds.ContinueStatement:
          return jumpTo(node as ts.BreakStatement, state);
        case kinds.IfStatement: {
          const { expression, thenStatement, elseStatement } = node as ts.IfStatement;
          const read = after(expression, state);
          const other = elseStatement ? after(elseStatement, read) : read;
          return either(after(thenStatement, read), other);
        }
        case kinds.ConditionalExpression: {
          const { condition, whenTrue, whenFalse } = node as ts.ConditionalExpression;
          const read = after(condition, state);
          return either(after(whenTrue, read), after(whenFalse, read));
        }
        case kinds.LabeledStatement: {
          const { statement } = node as ts.LabeledStatement;
          const target = { labels: labelsOf(statement), isLoop: false, breaks: [], continues: [] };
          return within(target, () => after(statement, state));
        }
        case kinds.SwitchStatement:
          return afterSwitch(node as ts.SwitchStatement, state);
        case kinds.TryStatement:
          return afterTry(node as ts.TryStatement, state);
        case kinds.DoStatement:
        case kinds.WhileStatement:
        case kinds.ForStatement:
        case kinds.ForInStatement:
        case kinds.ForOfStatement:
          return afterLoop(node as ts.ForStatement, state);
      }
      return inOrder(node, state);
    };
    const bodies = members.flatMap((other) => {
      const { body } = other as Partial<ts.ConstructorDeclaration>;
      const isRun = isStatic
        ? ts.isClassStaticBlockDeclaration(other)
        : other.kind === kinds.Constructor;
      return isRun && body ? body : [];
    });
    const end = bodies.reduce((state, body) => after(body, state), new Set([undefined]) as State);
    const values = [...either(end, ...exits)];
    const assigned = values.filter((value) => value !== undefined);
    if (
      assigned.length === 0 ||
      assigned.some((value) => isOwnName(value) || value.kind === kinds.SwitchStatement)
    )
      return undefined;
    const types = assigned.map((value) => widen(typeOf(value as ts.Expression)));
    if (!types.every((type) => type)) return undefined;
    if (types.every((type) => /^(null|undefined)$/.test(type!))) return undefined;
    const isUnset = values.length > assigned.length;
    return `(${[...new Set(types), ...(isUnset ? ["undefined"] : [])].join(" | ")})`;
  };
  const typeOfMembers = (members: Map<string | undefined, ClassMember[]>): LocalClass["own"] => {
    const fields: LocalClass["own"] = new Map();
    for (const [key, declared] of members) {
      const reader = declared.find(({ kind }) => kind === kinds.GetAccessor) ?? declared[0];
      const isPrivate = isModified(reader, /^private$/);
      if (key === undefined || isPrivate || reader.name.kind === kinds.PrivateIdentifier) continue;
      const type = typeOfMember(declared) ?? "unknown";
      const isHidden = isModified(reader, /^protected$/);
      fields.set(key, { type, isOptional: isPossible(declared[0]), ...(isHidden && { isHidden }) });
    }
    return fields;
  };
  const typeOfClass = (
    node: ts.ClassDeclaration,
    made?: Partial<Pick<ts.NewExpression, "typeArguments" | "arguments">>,
  ): Text => {
    const base = baseOf(node);
    const { statements } = node.parent as Partial<ts.Block>;
    const isMerged = statements?.some(
      (other) => other !== node && !!node.name && lastName(other) === node.name.text,
    );
    if (isMerged) return undefined;
    if (node.members.some(({ kind }) => kind === kinds.IndexSignature)) return undefined;
    if (classes.length > MAX_CLASSES * 4) return undefined;
    if (reading.has(node)) {
      isPartial = true;
      return node.typeParameters ? "any" : selfOf(node, "O", true);
    }
    reading.add(node);
    const whole = base && typeOfBase(base);
    const applied = (type: string): string =>
      (node.typeParameters ?? []).reduceRight((text, generic, at) => {
        const given = made?.typeArguments?.[at];
        const isInferred = !made || (!made.typeArguments && !!made.arguments?.length);
        const { defaultType = (generic as { default?: ts.TypeNode }).default } = generic;
        const read = given ?? (isInferred ? undefined : defaultType);
        return replaced(text, uniqueName(generic), `(${(read && known(read)) ?? "any"})`);
      }, type);
    if (node.members.length === 0) {
      reading.delete(node);
      return base ? whole && applied(whole) : "(new () => object)";
    }
    const [own, statics] = [false, true].map((isStatic) => membersOf(node, isStatic));
    const [ownType, staticType] = [own, statics].map(typeOfMembers);
    reading.delete(node);
    if (base && !whole) return undefined;
    const local = ONE_CLASS.exec(whole ?? "");
    const parent = local ? classes[Number(local[2])] : undefined;
    const id = SELF.exec(selfOf(node, "T", false))![1];
    const inherited = (fields: LocalClass["own"] = new Map()): LocalClass["own"] =>
      new Map(
        [...fields].map(([key, field]) => {
          const own = parent!.selves.filter((self) => self.endsWith("O"));
          return [key, { ...field, type: bound(field.type, own, Number(local![2])) }];
        }),
      );
    const fields = {
      own: new Map([...inherited(parent?.own), ...ownType]),
      statics: new Map([...inherited(parent?.statics), ...staticType]),
    };
    const held = [...fields.own.values(), ...fields.statics.values()].map(({ type }) => type);
    const isHeld = (self: string): boolean =>
      held.some((type) => mentions(type, RegExp(`\uE001${self}`)));
    const i = named({
      ...fields,
      selves: [
        ...(parent?.selves.filter((self) => self.endsWith("T")) ?? []),
        `${id}T`,
        `${id}O`,
      ].filter(isHeld),
      base: parent ? parent.base : whole,
      baseInstance: parent ? parent.baseInstance : whole && instanceOf(whole, base),
      maker: isModified(node, /^abstract$/) ? "abstract new" : "new",
      isOpen: own.has(undefined) || !!parent?.isOpen,
      isOpenStatic: statics.has(undefined) || !!parent?.isOpenStatic,
    });
    return applied(`\uE000S${i}\uE000`);
  };
  const classNamed = (
    callee: ts.Expression,
    seen: readonly ts.Node[] = [],
  ): ts.ClassDeclaration | undefined => {
    const node = unwrapped(callee);
    const binding = ts.isIdentifier(node) ? bindingOf(node) : undefined;
    if (binding && ts.isSourceFile(scopeOf(binding)) && known(node)) return undefined;
    const { initializer } = (binding?.parent ?? {}) as Partial<ts.VariableDeclaration>;
    const isConst = /^const\b/.test(binding?.parent.parent.getText() ?? "");
    const cls = isConst && initializer ? unwrapped(initializer) : (binding?.parent ?? node);
    if (isClass(cls)) return cls as ts.ClassDeclaration;
    const isAlias = ts.isIdentifier(cls) && cls !== node && !seen.includes(cls);
    return isAlias && isConst ? classNamed(cls, [...seen, cls]) : undefined;
  };
  const typeOfNamed = (cls: ts.ClassDeclaration, name: string, isStatic: boolean): Text => {
    const declared = membersOf(cls, isStatic).get(JSON.stringify(name));
    if (!declared) return typeOfInherited(cls, name, isStatic);
    const type = typeOfMember(declared);
    return type && isPossible(declared[0]) ? `(${type} | undefined)` : type;
  };
  const typeOfInherited = (cls: ts.ClassDeclaration, name: string, isStatic: boolean): Text => {
    const base = baseOf(cls);
    if (!base) return nativeProperty(name, isStatic);
    const whole = typeOfBase(base);
    if (!whole) return undefined;
    return propertyOf(isStatic ? whole : instanceOf(whole, base), name, cls);
  };
  const typeOfItem = (cls: ts.ClassDeclaration, key: ts.Expression, isStatic: boolean): Text => {
    const names = [...membersOf(cls, isStatic).keys()].filter((name) => name !== undefined);
    if (ts.isNumericLiteral(key) && names.includes(JSON.stringify(key.text)))
      return typeOfNamed(cls, key.text, isStatic);
    const base = baseOf(cls);
    const whole = base && typeOfBase(base);
    if (!whole) return undefined;
    const type = ts.isNumericLiteral(key) ? key.text : (typeOf(key) ?? "unknown");
    const item = at(isStatic ? whole : instanceOf(whole, base), type);
    if (names.length === 0 || /^(\d+|number|any|unknown)$/.test(type)) return item;
    return `(0 extends 1 & ${type} ? ${item} : [Extract<${type}, ${names.join(" | ")}>] extends [never] ? ${item} : unknown)`;
  };
  const classAround = (
    node: ts.Node,
  ): { cls: ts.ClassDeclaration; isStatic: boolean } | undefined => {
    let member = node;
    while (member.parent && !isClass(member.parent)) {
      const isArrow = member !== fn && ts.isArrowFunction(member);
      if (isFunction(member) && !isArrow) return undefined;
      member = member.parent;
    }
    const cls = member.parent as ts.ClassDeclaration | undefined;
    if (!cls?.members.includes(member as ts.ClassElement)) return undefined;
    const isStatic = isModified(member, /^static$/) || ts.isClassStaticBlockDeclaration(member);
    return { cls, isStatic };
  };
  const typeOfThis = (node: ts.Node): Text => {
    const around = classAround(node);
    return around && reading.has(around.cls) ? selfOf(around.cls, "T", around.isStatic) : undefined;
  };
  const typeOfOwn = (
    { expression }: ts.PropertyAccessExpression,
    name: string | undefined,
    key: ts.Expression,
  ): Text => {
    const read = (cls: ts.ClassDeclaration, isStatic: boolean): Text =>
      name === undefined ? typeOfItem(cls, key, isStatic) : typeOfNamed(cls, name, isStatic);
    const isSuper = expression.kind === kinds.SuperKeyword;
    if (!isSuper && expression.kind !== kinds.ThisKeyword) {
      const named = ts.isIdentifier(expression) ? classNamed(expression) : undefined;
      return named && reading.has(named) ? read(named, true) : undefined;
    }
    const { cls, isStatic } = classAround(expression) ?? {};
    if (!cls) return undefined;
    return isSuper && name !== undefined
      ? typeOfInherited(cls, name, isStatic!)
      : read(cls, isStatic!);
  };
  const declaredFunction = (
    callee: ts.Expression,
  ): { fn: ts.Node; isTyped?: boolean } | undefined => {
    const node = unwrapped(callee);
    if (isFunctionLiteral(node)) return { fn: node };
    const name = ts.isPropertyAccessExpression(node) ? (node.name as ts.Identifier) : node;
    if (!ts.isIdentifier(name)) return undefined;
    const isOut = importLink && isImported(name);
    const found = name === node ? bindingOf(name) : undefined;
    const binding = isOut ? importedBinding(name, importLink!) : found;
    const { initializer, parent } = (binding?.parent ?? {}) as Partial<ts.VariableDeclaration>;
    const isConst = /^const\b/.test(parent?.getText() ?? "");
    const fn = isConst && initializer ? unwrapped(initializer) : binding?.parent;
    if (!fn || !(isFunctionLiteral(fn) || ts.isFunctionDeclaration(fn))) return undefined;
    return { fn, isTyped: !!isOut || !!(ts.isSourceFile(scopeOf(binding!)) && known(name)) };
  };
  const functionNamed = (callee: ts.Expression): ts.Node | undefined => {
    const { fn, isTyped } = declaredFunction(callee) ?? {};
    return isTyped && !(fn as ts.FunctionDeclaration).typeParameters ? undefined : fn;
  };
  const instantiated = (
    fn: ts.FunctionDeclaration,
    call: ts.CallExpression,
    isThrough: boolean,
  ): Text => {
    const generics = [...(fn.typeParameters ?? [])];
    const names = generics.map(uniqueName);
    const constraints = generics.map(({ constraint }) => constraint && known(constraint));
    const type = returnedBy(fn, isThrough);
    if (names.length === 0 || !type) return type;
    const isUnread = (constraint: Text, i: number): boolean =>
      !!generics[i].constraint &&
      (!constraint || names.slice(i + 1).some((n) => constraint.includes(n)));
    if (constraints.some(isUnread)) return undefined;
    const { typeArguments: given, arguments: args } = call;
    const inferred = new Set<string>();
    const infer = (name: string): string => {
      inferred.add(name);
      return `(infer ${name})`;
    };
    const pattern = ({ type, dotDotDotToken }: ts.ParameterDeclaration): string => {
      const isOpaque = ({ kind }: ts.Node): boolean =>
        /^(Mapped|IndexedAccess|Conditional)Type/.test(kinds[kind]);
      const text = (type && !nodesIn(type).some(isOpaque) && known(type)) || "unknown";
      return `${dotDotDotToken ? "..." : ""}${text.replace(/\b__T\d+\b/g, (name) => (names.includes(name) ? infer(name) : name))}`;
    };
    const parameters = fn.parameters
      .filter(({ name }) => name.getText() !== "this")
      .slice(0, args.length);
    const patterns = given ? names.slice(0, given.length).map(infer) : parameters.map(pattern);
    const count = parameters.at(-1)?.dotDotDotToken ? args.length : parameters.length;
    const passed = given ?? args.slice(0, count);
    const types = passed.map((arg, i) => {
      if (given) return known(arg) ?? "unknown";
      const isBound =
        constraints[generics.findIndex((t) => t.name.text === parameters[i]?.type?.getText())];
      const literal = isBound ? literalText(arg as ts.Expression) : undefined;
      if (literal !== undefined) return JSON.stringify(literal);
      return widen(typeOf(arg as ts.Expression, isThrough)) ?? "unknown";
    });
    const returned = names.reduceRight((text, name, i) => {
      const { constraint, defaultType } = generics[i];
      const d = defaultType ?? (generics[i] as { default?: ts.TypeNode }).default;
      const byDefault = (d && known(d)) ?? (constraint ? "any" : "unknown");
      if (!inferred.has(name)) return replaced(text, name, `(${byDefault})`);
      return constraint ? `([${name}] extends [${constraints[i]}] ? ${text} : unknown)` : text;
    }, type);
    return `([${types.join(", ")}] extends [${patterns.join(", ")}] ? ${returned} : unknown)`;
  };
  const typeOfObject = (node: ts.ObjectLiteralExpression, isThrough: boolean): Text => {
    let whole = "";
    let own = new Map<string, string>();
    const close = (): void => {
      const type = `{ ${[...own].map((field) => field.join(": ")).join("; ")} }`;
      if (own.size > 0) whole = whole ? `(Omit<${whole}, keyof ${type}> & ${type})` : type;
      own = new Map();
    };
    for (const property of node.properties) {
      const { initializer, expression, name } = property as ts.PropertyAssignment &
        ts.SpreadAssignment;
      if (property.kind === kinds.SpreadAssignment) {
        const type = typeOf(expression, isThrough);
        if (!type) return undefined;
        close();
        whole = `([${whole || "{}"}, ${type}] extends [infer __W, infer __S] ? 0 extends 1 & __S ? any : unknown extends __S ? unknown : __S extends object ? Omit<__W, keyof __S> & { [__K in keyof __S]: __S[__K] | ({} extends Pick<__S, __K> ? __K extends keyof __W ? __W[__K] : never : never) } : __W : never)`;
        continue;
      }
      const text = textOfName(name);
      const key = text === undefined ? "[__key: string]" : JSON.stringify(text);
      if (property.kind === kinds.SetAccessor && own.has(key)) continue;
      const isGetter = property.kind === kinds.GetAccessor;
      const type = isFunction(property)
        ? (isGetter ? returnedBy : typeOfFunction)(property, isThrough)
        : widen(typeOf(initializer ?? (name as ts.Node as ts.Expression), isThrough));
      own.set(key, (text !== undefined && type) || "unknown");
    }
    close();
    return whole || "{}";
  };
  const member = (holder: string, name: string, type: string): string =>
    `(${holder} extends { ${JSON.stringify(name)}: ${type} } ? __R : unknown)`;
  const isLiteral = (value: ts.Expression): boolean => {
    const node = unwrapped(value);
    const { whenTrue, whenFalse } = node as ts.ConditionalExpression;
    if (node.kind === kinds.ConditionalExpression)
      return isLiteral(whenTrue) && isLiteral(whenFalse);
    return /^(Object|Array)Literal/.test(kinds[node.kind]);
  };
  const memberOfClass = (holder: string, name: string, type: string, absent = ""): string => {
    const key = JSON.stringify(name);
    return `(${holder} extends infer __H ? 0 extends 1 & __H ? any : __H extends { ${key}: infer __F } ? 0 extends 1 & __F ? any : __F extends ${type} ? __R : __F extends null | undefined ? never : unknown : __H extends { ${key}?: infer __F } ? 0 extends 1 & __F ? any : (__F extends ${type} ? __R : __F extends null | undefined ? never : unknown)${absent} : unknown : never)`;
  };
  const nativeProperty = (name: string, isStatic: boolean): Text => {
    const prototype = isStatic ? Function.prototype : Object.prototype;
    return name in prototype
      ? at(isStatic ? "Function" : "Object", JSON.stringify(name))
      : undefined;
  };
  const inheritedProperty = (name: string): string => {
    if (name in Object.prototype && !name.startsWith("__"))
      return `Object[${JSON.stringify(name)}]`;
    return name in Function.prototype
      ? `__L extends Function ? Function[${JSON.stringify(name)}] : unknown`
      : "unknown";
  };
  const bound = (type: string, selves: string[], i: number, inside?: ts.ClassDeclaration): string =>
    selves.reduce(
      (text, self) =>
        ["I", "S"].reduce((whole, side) => {
          const isOwn = inside && self.endsWith("T");
          const to = isOwn ? selfOf(inside, "T", side === "S") : `\uE000${side}${i}\uE000`;
          return replaced(whole, `\uE001${self}${side}\uE001`, to);
        }, text),
      type,
    );
  const propertyOf = (holder: string, name: string, inside?: ts.ClassDeclaration): string => {
    const key = JSON.stringify(name);
    const self = SELF.exec(holder);
    if (self?.[0] === holder)
      return typeOfNamed(selves[Number(self[1])], name, self[3] === "S") ?? "unknown";
    const [, side, i] = ONE_CLASS.exec(holder) ?? [];
    if (side) {
      const { own, statics, base, baseInstance, isOpen, isOpenStatic, selves } = classes[Number(i)];
      const field = (side === "I" ? own : statics).get(key);
      if (field && (inside || !field.isHidden)) {
        const type = bound(field.type, selves, Number(i), inside);
        return field.isOptional ? `(${type} | undefined)` : type;
      }
      if (side === "S" && name === "prototype") return `\uE000I${i}\uE000`;
      const inherited = side === "I" ? baseInstance : base;
      if (side === "I" ? isOpen : isOpenStatic) return "unknown";
      if (!inherited) return nativeProperty(name, side === "S") ?? "unknown";
      return propertyOf(inherited, name, inside);
    }
    if (!holdsRelation(holder)) {
      const byDefault = inheritedProperty(name);
      const isHidden = inside && byDefault.endsWith("unknown");
      const absent = isHidden ? byDefault.replace(/unknown$/, "any") : byDefault;
      return at(`NonNullable<${holder}>`, key, absent)!;
    }
    if (!isOfClass(holder)) return member(holder, name, "infer __R");
    return memberOfClass(holder, name, "infer __R", " | undefined");
  };
  const isOptional = (node: ts.Node): node is ts.PropertyAccessExpression => {
    const { questionDotToken, expression } = node as ts.PropertyAccessExpression;
    if (!isAccess(node) && !ts.isCallExpression(node)) return false;
    return !!questionDotToken || isOptional(expression);
  };
  const isEarlierOverload = (name: string, args: readonly ts.Expression[]): boolean => {
    if (/^(first|last|take)$/.test(name)) return args.length === 0;
    const [arg] = args;
    if (args.length !== 1 || name === "select") return !!arg && isFunctionLiteral(arg);
    return name === "find" && (ts.isStringLiteralLikeNode(arg) || ts.isNumericLiteral(arg));
  };
  const typeOf = (node: ts.Expression, isThrough = false): string | undefined => {
    const types = typesRead[+isThrough];
    if (types.has(node)) return types.get(node);
    const isOuterPartial = isPartial;
    isPartial = false;
    const found = readType(node, isThrough);
    const type = found && isOptional(node) ? `(${found} | undefined)` : found;
    if (!isPartial || reading.size === 0) types.set(node, type);
    isPartial = reading.size > 0 && (isPartial || isOuterPartial);
    return type;
  };
  const holderType = (
    node: ts.PropertyAccessExpression,
    isThrough: boolean,
    holder = node.expression,
  ): string | undefined => {
    const type = typeOf(holder, isThrough);
    let cast: ts.Node = holder;
    while (isWrapped(cast)) {
      const { type: to, expression } = cast as ts.AsExpression;
      const isAny = to && to.getText() !== "const" && !known(to);
      if (isAny && type !== "any" && !holdsRelation(type)) return undefined;
      cast = expression;
    }
    return type && isOptional(node) ? `NonNullable<${type}>` : type;
  };
  const readType = (node: ts.Expression, isThrough: boolean): string | undefined => {
    if (node.kind === kinds.ThisKeyword) {
      let outer: ts.Node = node;
      const isScope = (): boolean =>
        outer === fn ||
        ts.isSourceFile(outer) ||
        ts.isPropertyDeclaration(outer) ||
        ts.isClassStaticBlockDeclaration(outer) ||
        (isFunction(outer) && !ts.isArrowFunction(outer));
      while (!isScope()) outer = outer.parent;
      return outer === fn ? SCOPE_RELATION : typeOfThis(node);
    }
    if (ts.isIdentifier(node)) return typeOfName(node, isThrough);
    if (isFunctionLiteral(node)) return typeOfFunction(node, isThrough);
    if (ts.isObjectLiteralExpression(node)) return typeOfObject(node, isThrough);
    if (ts.isStringLiteralLikeNode(node)) return "string";
    if (/^(Template|TypeOf)Expression$/.test(kinds[node.kind])) return "string";
    if (/^(null|true|false)$/.test(node.getText())) return node.getText();
    if (ts.isNumericLiteral(node)) return "number";
    if (node.kind === kinds.BigIntLiteral) return "bigint";
    if (node.kind === kinds.RegularExpressionLiteral) return "RegExp";
    if (node.kind === kinds.VoidExpression) return "undefined";
    if (node.kind === kinds.DeleteExpression) return "boolean";
    if (isAccess(node)) {
      const member = (node as Partial<ts.PropertyAccessExpression>).name;
      const klass = member && isImported(member as ts.Identifier) ? known(node) : undefined;
      if (klass) return `typeof ${klass}`;
      const name = accessName(node);
      const { argumentExpression: key } = node as ts.Node as ts.ElementAccessExpression;
      const own = typeOfOwn(node as ts.PropertyAccessExpression, name, key);
      if (own) return own;
      const holder = holderType(node as ts.PropertyAccessExpression, isThrough);
      if (name !== undefined) return holder && propertyOf(holder, name);
      return at(holder, ts.isNumericLiteral(key) ? key.text : (typeOf(key) ?? "unknown"));
    }
    if (ts.isCallExpression(node)) {
      const callee = isApplied(node.expression) ? node.expression.expression : node.expression;
      const local = callee === node.expression ? functionNamed(callee) : undefined;
      if (local) return instantiated(local as ts.FunctionDeclaration, node, isThrough);
      const [arg] = node.arguments;
      if (callee.getText() === "Promise.resolve" && arg)
        return `Promise<Awaited<${typeOf(arg, isThrough) ?? "unknown"}>>`;
      const type = holderType(node as ts.Node as ts.PropertyAccessExpression, isThrough, callee);
      const returned = returnTypes.get(type ?? "");
      if (returned !== undefined) return returned;
      const instantiate = callee === node.expression && genericReturns.get(type ?? "");
      if (instantiate) return instantiate(node, isThrough);
      const name = accessName(callee);
      const holder = name && holderType(callee as ts.PropertyAccessExpression, isThrough);
      if (!holdsRelation(type) || !holder) {
        const from = isAccess(callee) ? kinds[unwrapped(callee.expression).kind] : "Call";
        const isInside = isInClass(node);
        const declared = declaredFunction(callee)?.fn as ts.FunctionDeclaration | undefined;
        const annotated = declared?.type?.getText().includes("Relation<") && known(declared.type);
        if (annotated) return annotated;
        if (from === "Call" && node.arguments.length === 0 && /^typeof [\w$]+$/.test(type ?? ""))
          return taken("() => infer __R", type, isInside);
        if (!holder || /^This/.test(from)) return returnOf(type, isInside);
        const made = unwrapped((callee as ts.PropertyAccessExpression).expression);
        const isLinked = ts.isCallExpression(made) && isAccess(unwrapped(made.expression));
        if (!isLinked || /^typeof [^ ]+$/.test(holder))
          return relationOf(holder, returnOf(type, isInside));
        if (isOfClass(holder)) return returnOf(type, isInside);
        const result = relationOf("__C", returnOf(propertyOf("__C", name), isInside));
        return `(${holder} extends infer __C ? ${result} : never)`;
      }
      const signature = isEarlierOverload(name, node.arguments)
        ? "{ (...args: any): infer __R; (...args: any): any }"
        : "(...args: any) => infer __R";
      return (isOfClass(holder) ? memberOfClass : member)(holder, name, signature);
    }
    if (ts.isNewExpression(node)) {
      const cls = classNamed(node.expression);
      const whole = cls?.typeParameters ? typeOfClass(cls, node) : typeOf(node.expression);
      const given = node.typeArguments?.map((type) => typed(type) ?? "any");
      const isApplied = given && !cls && /^typeof [^ <]+$/.test(whole ?? "");
      const klass = isApplied ? `${whole}<${given.join(", ")}>` : whole;
      const self = SELF.exec(klass ?? "");
      if (self && self[0] === klass) return klass.replace("S\uE001", "I\uE001");
      const made = taken("abstract new (...args: any) => infer __R", "__C");
      if (ONE_CLASS.test(klass ?? "")) return instanceOf(klass!, {});
      if (!klass || !isOfClass(klass))
        return taken("abstract new (...args: any) => infer __R", klass);
      return `(${klass} extends infer __C ? unknown extends __C ? any : ${made} : never)`;
    }
    if (ts.isBinaryExpression(node)) return typeOfBinary(node, isThrough);
    const { expression: inner, type } = node as ts.AsExpression;
    switch (node.kind) {
      case kinds.ConditionalExpression:
        return combined(read(node), isThrough);
      case kinds.PostfixUnaryExpression:
      case kinds.PrefixUnaryExpression:
        if (node.getText().startsWith("!")) return "boolean";
        if (/^\+[^+]/.test(node.getText())) return "number";
        return numeric(typeOf((node as ts.PrefixUnaryExpression).operand));
      case kinds.ArrayLiteralExpression: {
        const types = (node as ts.ArrayLiteralExpression).elements.map((e) => typeOf(e, isThrough));
        return `(${types.map((type) => type ?? "unknown").join(" | ") || "unknown"})[]`;
      }
      case kinds.TypeAssertionExpression:
      case kinds.AsExpression: {
        const isConst = type.getText() === "const";
        const cast = isConst ? undefined : known(type);
        if (cast && !isThrough) return cast;
        if (typed(type) === "any" && isInClass(node)) return "any";
        const value = typeOf(inner, isThrough);
        const isUnread = !isConst && !cast && (isLiteral(inner) || isOfClass(value ?? ""));
        return isUnread ? undefined : value;
      }
      case kinds.ParenthesizedExpression:
      case kinds.SatisfiesExpression:
        return typeOf(inner, isThrough);
      case kinds.NonNullExpression:
        return wrap("NonNullable", typeOf(inner, isThrough));
      case kinds.AwaitExpression:
        return wrap("Awaited", typeOf(inner, isThrough));
      case kinds.TaggedTemplateExpression:
        return returnOf(typeOf((node as ts.TaggedTemplateExpression).tag, isThrough));
      case kinds.SpreadElement:
        return iterated(typeOf(inner, isThrough));
      case kinds.ClassExpression:
        return typeOfClass(node as ts.Node as ts.ClassDeclaration);
      default:
        return undefined;
    }
  };
  const read = (node: ts.Expression): ScopeReturn[] => {
    if (node.kind === kinds.ParenthesizedExpression)
      return read((node as ts.ParenthesizedExpression).expression);
    if (node.kind === kinds.ConditionalExpression) {
      const { whenTrue, whenFalse } = node as ts.ConditionalExpression;
      return [...read(whenTrue), ...read(whenFalse)];
    }
    if (ts.isBinaryExpression(node)) {
      const { left, operatorToken, right } = node;
      const narrow = {
        "&&": (type: string) =>
          `(${type} extends infer __T ? __T extends string ? "" : __T extends number ? 0 : Extract<__T, null | undefined | false> : never)`,
        "||": (type: string) => `Exclude<${type}, null | undefined | false | 0 | "">`,
        "??": (type: string) => `NonNullable<${type}>`,
      }[operatorToken.getText().replace(/(..)=$/, "$1")];
      if (narrow) {
        const [isAnd, isOr] = ["&&", "||"].map((o) => operatorToken.getText().startsWith(o));
        const kept = read(left).map(({ type, through, isFalsy }) => ({
          type: type && narrow(type),
          through: through && narrow(through),
          isFalsy: isFalsy || (isAnd && !type && !through),
        }));
        return [...kept.filter(({ isFalsy }) => !isOr || !isFalsy), ...read(right)];
      }
    }
    const declared = ts.isIdentifier(node) ? readName(node) : undefined;
    if (declared) return declared;
    const type = typeOf(node);
    const through = typeOf(node, true);
    const isCast = node.kind === kinds.AsExpression && known((node as ts.AsExpression).type);
    return [{ type, ...(!isCast && through !== type && { through }) }];
  };
  const returnsIn = ({ body }: FunctionLiteral): ScopeReturn[] => {
    if (!body) return [{}];
    if (!ts.isBlock(body)) return read(body);
    const returns: ScopeReturn[] = [];
    const visit = (node: ts.Node): void => {
      if ((node as Partial<ts.FunctionDeclaration>).parameters) return;
      const { expression } = node as ts.ReturnStatement;
      if (node.kind === kinds.ReturnStatement)
        returns.push(...(expression ? read(expression) : [{ type: "undefined" }]));
      else node.forEachChild(visit);
    };
    visit(body);
    if (isFallenThrough(body)) returns.push({ type: "undefined" });
    return returns;
  };
  return returnsIn(fn).map(({ type, through, isFalsy }) => ({
    type: type && spelled(type),
    ...(through && { through: spelled(through) }),
    ...(isFalsy && { isFalsy }),
  }));
}

function isKnown(type: string | undefined): boolean {
  return type !== undefined && !/^(unknown|any)$/.test(type);
}

function isLeft(root: ts.Node): boolean {
  const visit = (node: ts.Node, isNested: boolean): boolean => {
    if ((node as Partial<ts.FunctionDeclaration>).parameters) return false;
    if (node.kind === ts.SyntaxKind.BreakStatement)
      return !isNested || (node as ts.BreakStatement).label !== undefined;
    const isTarget = node !== root && /^(For|While|Do|Switch)/.test(ts.SyntaxKind[node.kind]);
    return node.forEachChild((child) => visit(child, isNested || isTarget) || undefined) ?? false;
  };
  return visit(root, false);
}

function isFallenThrough(node: ts.Node | undefined): boolean {
  if (!node) return true;
  const kinds = ts.SyntaxKind;
  if (/^(Return|Throw|Break|Continue)/.test(kinds[node.kind])) return false;
  const { statements } = node as Partial<ts.Block>;
  if (statements) return statements.every(isFallenThrough);
  if (node.kind === kinds.IfStatement) {
    const { thenStatement, elseStatement } = node as ts.IfStatement;
    return isFallenThrough(thenStatement) || isFallenThrough(elseStatement);
  }
  if (node.kind === kinds.TryStatement) {
    const { tryBlock, catchClause, finallyBlock } = node as ts.TryStatement;
    if (finallyBlock && !isFallenThrough(finallyBlock)) return false;
    return isFallenThrough(tryBlock) || (!!catchClause && isFallenThrough(catchClause.block));
  }
  if (isLeft(node)) return true;
  if (node.kind === kinds.SwitchStatement) {
    const { clauses } = (node as ts.SwitchStatement).caseBlock;
    const isTotal = clauses.some(({ kind }) => kind === kinds.DefaultClause);
    return !isTotal || isFallenThrough(clauses.at(-1));
  }
  if (node.kind === kinds.ForStatement) return !!(node as ts.ForStatement).condition;
  const isLoop = node.kind === kinds.WhileStatement || node.kind === kinds.DoStatement;
  return !isLoop || (node as ts.WhileStatement).expression.kind !== kinds.TrueKeyword;
}

function isApplied(callee: ts.Expression): callee is ts.PropertyAccessExpression {
  return ts.isPropertyAccessExpression(callee) && /^(call|apply)$/.test(callee.name.text);
}

function renderScopeParam(p: ts.ParameterDeclaration, typeText: TypeText): string {
  const name = p.name.getText();
  const type = p.type && typeText(p.type);
  if (p.dotDotDotToken) return `...${name}: ${!type || type === "unknown" ? "unknown[]" : type}`;
  const optional = p.questionToken != null || p.initializer != null ? "?" : "";
  if (type) return `${name}${optional}: ${type}`;
  if (!p.initializer) return `${name}: unknown`;
  return `${name}${optional}: ${inferLiteralType(p.initializer)}`;
}

function inferLiteralType(expr: ts.Expression): string {
  switch (expr.kind) {
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
      return "boolean";
    case ts.SyntaxKind.NumericLiteral:
      return "number";
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
      return "string";
    default:
      return "unknown";
  }
}

function readEnumCall(call: ts.CallExpression): EnumCall | null {
  const [attrArg, mapArg, optsArg] = call.arguments;
  if (!attrArg || !ts.isStringLiteralLikeNode(attrArg)) return null;
  if (!mapArg) return null;
  const values = readEnumValues(mapArg);
  if (!values) return null;
  return {
    kind: "enum",
    attr: attrArg.text,
    values,
    mappedValues: readEnumMappedValues(mapArg),
    options: readRecordLiteral(optsArg),
  };
}

function readEnumMappedValues(node: ts.Expression): string[] {
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((_, i) => String(i));
  if (!ts.isObjectLiteralExpression(node)) return [];
  const out: string[] = [];
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p)) return [];
    const v = p.initializer;
    if (ts.isNumericLiteral(v)) out.push(v.text);
    else if (
      ts.isPrefixUnaryExpression(v) &&
      v.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(v.operand)
    )
      out.push(`-${v.operand.text}`);
    else if (ts.isStringLiteralLikeNode(v)) out.push(JSON.stringify(v.text));
    else return [];
  }
  return [...new Set(out)];
}

function readEnumValues(node: ts.Expression): string[] | null {
  if (ts.isObjectLiteralExpression(node)) return objectKeys(node);
  if (ts.isArrayLiteralExpression(node)) {
    const out: string[] = [];
    for (const el of node.elements) {
      if (!ts.isStringLiteralLikeNode(el)) return null;
      out.push(el.text);
    }
    return out;
  }
  return null;
}

function isExtendOf(node: ts.Expression, receiver: string): boolean {
  return (
    ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "extend" &&
    node.arguments[0] !== undefined &&
    unwrapped(node.arguments[0]).getText() === receiver
  );
}

/** @noRailsEquivalent PERMANENT */
export type FunctionLiteral = ts.ArrowFunction | ts.FunctionExpression;

/** @noRailsEquivalent PERMANENT */
export function isFunctionLiteral(node: ts.Node): node is FunctionLiteral {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/** @noRailsEquivalent PERMANENT */
export function eachMethodCall(
  block: FunctionLiteral,
  read: (method: string, args: readonly ts.Expression[]) => void,
): void {
  const receiver = block.parameters[0]?.name.getText();
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === receiver
    ) {
      read(node.expression.name.text, node.arguments);
    }
    node.forEachChild(visit);
  };
  visit(block.body);
}

/** @noRailsEquivalent PERMANENT */
export function isUndefined(node: ts.Expression): boolean {
  return ts.isIdentifier(node) && node.text === "undefined";
}

function propertyValue(node: ts.Expression | undefined, key: string): ts.Expression | undefined {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    if ((ts.isIdentifier(p.name) || ts.isStringLiteralLikeNode(p.name)) && p.name.text === key) {
      return isUndefined(p.initializer) ? undefined : p.initializer;
    }
  }
  return undefined;
}

function readNameOption(options: ts.Expression | undefined, key: string): string | null | false {
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  for (const p of options.properties) {
    if (ts.isPropertyAssignment(p)) continue;
    const { name } = p as Partial<ts.NamedMemberBase>;
    if (!name || name.getText() === key) return false;
  }
  const value = propertyValue(options, key);
  if (!value || value.kind === ts.SyntaxKind.NullKeyword) return null;
  if (value.kind === ts.SyntaxKind.FalseKeyword) return null;
  return ts.isStringLiteralLikeNode(value) ? value.text : false;
}

function readRecordLiteral(node: ts.Expression | undefined): RecordLiteral {
  if (!node || !ts.isObjectLiteralExpression(node)) return {};
  const out: RecordLiteral = {};
  for (const prop of node.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key =
      prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLikeNode(prop.name))
        ? prop.name.text
        : null;
    if (!key) continue;
    out[key] = prop.initializer.getText();
  }
  return out;
}

/** @internal */
export function findIncludeCalls(sourceFile: ts.SourceFile): IncludeCall[] {
  let includeImported = false;
  for (const stmt of sourceFile.statements) {
    if (!ts.isImportDeclaration(stmt)) continue;
    if (!ts.isStringLiteralLikeNode(stmt.moduleSpecifier)) continue;
    if (stmt.moduleSpecifier.text !== "@blazetrails/activesupport") continue;
    const named = stmt.importClause?.namedBindings;
    if (named && ts.isNamedImports(named)) {
      for (const el of named.elements) {
        const importedName = el.propertyName?.text ?? el.name.text;
        if (importedName === "include" && el.name.text === "include") includeImported = true;
      }
    }
  }
  if (!includeImported) return [];

  interface DeclaredClass {
    exported: boolean;
    typeParams: string;
  }
  const declaredClasses = new Map<string, DeclaredClass>();
  for (const stmt of sourceFile.statements) {
    if (!ts.isClassDeclaration(stmt) || !stmt.name) continue;
    const exported = (stmt.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    let typeParams = "";
    if (stmt.typeParameters && stmt.typeParameters.length > 0) {
      const first = stmt.typeParameters[0].pos;
      const last = stmt.typeParameters[stmt.typeParameters.length - 1].end;
      typeParams = `<${sourceFile.text.slice(first, last)}>`;
    }
    declaredClasses.set(stmt.name.text, { exported, typeParams });
  }

  const out: IncludeCall[] = [];
  for (const stmt of sourceFile.statements) {
    if (!ts.isExpressionStatement(stmt)) continue;
    const call = stmt.expression;
    if (!ts.isCallExpression(call)) continue;
    if (!ts.isIdentifier(call.expression) || call.expression.text !== "include") continue;
    const [classArg, modArg] = call.arguments;
    if (!classArg || !modArg) continue;
    if (!ts.isIdentifier(classArg)) continue;
    const meta = declaredClasses.get(classArg.text);
    if (!meta) continue;
    if (!isTypeofQueryable(modArg)) continue;
    out.push({
      className: classArg.text,
      moduleExpr: modArg.getText(),
      classExported: meta.exported,
      classTypeParams: meta.typeParams,
    });
  }
  return out;
}

function isTypeofQueryable(expr: ts.Expression): boolean {
  if (ts.isIdentifier(expr)) return true;
  if (ts.isPropertyAccessExpression(expr)) return isTypeofQueryable(expr.expression);
  return false;
}

function objectKeys(obj: ts.ObjectLiteralExpression): string[] {
  const keys: string[] = [];
  for (const p of obj.properties) {
    if (!ts.isPropertyAssignment(p)) continue;
    if (p.name && (ts.isIdentifier(p.name) || ts.isStringLiteralLikeNode(p.name))) {
      keys.push(p.name.text);
    }
  }
  return keys;
}
