import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import {
  accessName,
  ASSIGNMENT,
  isAccess,
  isBinding,
  isMemberName,
  isMutation,
  isWrapped,
  lastName,
  literalText,
  mutatedArgument,
  namesIn,
  nodesIn,
  staticClass,
  unwrapped,
  wrapping,
} from "./walker.js";
import {
  assignsTo,
  defaultName,
  calledStatics,
  classesNamed,
  exportOf,
  exportsOf,
  handedTo,
  heirsOf,
  importedBinding,
  importedNodes,
  isCallable,
  isRun,
  isRunBy,
  isRunOn,
  memberAround,
  memberOf,
  type Link,
  valuesOf,
} from "./module-links.js";

type FunctionNode = ts.Node &
  Pick<ts.MethodDeclaration, "type" | "parameters"> & { name?: ts.Node; body?: ts.Node };
type Called = ts.CallExpression | ts.NewExpression;
type ClassNode = ts.ClassDeclaration | ts.ClassExpression;
type Kind = "list" | "box" | "any";
type Seen = Map<unknown, Set<string>>;

type Reached = { nodes: Set<ts.Node>; classes: { node: ts.Node; instance: boolean }[] };
type Reference = { call?: Called; callback?: ts.Node };

function isPattern({ kind }: ts.Node): boolean {
  return /Binding(Element|Pattern)$/.test(ts.SyntaxKind[kind]);
}

function isFunction(node: ts.Node): node is FunctionNode {
  return (node as Partial<FunctionNode>).parameters !== undefined;
}

function isCalled(node: ts.Node): node is Called {
  return ts.isCallExpression(node) || ts.isNewExpression(node);
}

function isClassNode(node: ts.Node): node is ClassNode {
  return ts.isClassDeclaration(node) || node.kind === ts.SyntaxKind.ClassExpression;
}

const argumentsOf = (call: Called): readonly ts.Node[] => call.arguments ?? [];

function isScope(node: ts.Node, hoisted: boolean): boolean {
  if (ts.isSourceFile(node) || ts.isModuleBlock(node) || isFunction(node)) return true;
  return !hoisted && /^(Block|CaseBlock|CatchClause|For)/.test(ts.SyntaxKind[node.kind]);
}

function scopeOf(name: ts.Identifier): ts.Node {
  let node = name.parent;
  while (isPattern(node)) node = node.parent;
  const { Parameter, TypeParameter, ClassExpression, VariableDeclaration } = ts.SyntaxKind;
  if (node.kind === Parameter || node.kind === TypeParameter) return node.parent;
  if (ts.isFunctionExpression(node) || node.kind === ClassExpression) return node;
  const hoisted = node.kind === VariableDeclaration && /^var\b/.test(node.parent.getText());
  let scope = node.parent;
  while (!isScope(scope, hoisted)) scope = scope.parent;
  return scope;
}

/** @noRailsEquivalent PERMANENT */
export function writtenFrom(target: ts.Node): { value: ts.Node; nested: boolean } | undefined {
  let node = target;
  for (let nested = false; ; node = node.parent) {
    const { parent } = node;
    if (ts.isBinaryExpression(parent) && parent.left === node) {
      const isAssigned = ASSIGNMENT.test(parent.operatorToken.getText());
      return isAssigned ? { value: parent.right, nested } : undefined;
    }
    if (parent.kind === ts.SyntaxKind.ForOfStatement) {
      const { initializer, expression } = parent as ts.ForOfStatement;
      return initializer === node ? { value: expression, nested: true } : undefined;
    }
    const { PropertyAssignment, ShorthandPropertyAssignment, SpreadElement } = ts.SyntaxKind;
    if (isWrapped(parent)) continue;
    nested = true;
    if (ts.isArrayLiteralExpression(parent) || ts.isObjectLiteralExpression(parent)) continue;
    if (parent.kind === SpreadElement || parent.kind === ShorthandPropertyAssignment) continue;
    if (parent.kind !== PropertyAssignment) return undefined;
    if ((parent as ts.PropertyAssignment).initializer !== node) return undefined;
  }
}

/** @noRailsEquivalent PERMANENT */
export function returnsOf(fn: FunctionNode): ts.Node[] {
  const { body, type } = fn;
  const values: ts.Node[] = type ? [type] : [];
  if (!body) return values;
  if (!ts.isBlock(body)) return [...values, body];
  const visit = (node: ts.Node): void => {
    if (isFunction(node)) return;
    const { expression } = node as ts.ReturnStatement;
    if (/^(Return|Yield)/.test(ts.SyntaxKind[node.kind]) && expression) values.push(expression);
    node.forEachChild(visit);
  };
  body.forEachChild(visit);
  return values;
}

const INSTANCE_CONTAINERS =
  /^(Readonly)?(Array|Set|Map)$|^(Promise|PromiseLike|Weak(Set|Map)|(Async)?(Iterable|Iterator|Generator)|Partial|Readonly|Required|Record|Pick|Omit|NonNullable|Awaited|InstanceType|Relation|CollectionProxy)$/;

function isInstanceType(name: ts.Node): boolean {
  const { TypeQuery, TypeReference, ConstructorType, ConstructSignature } = ts.SyntaxKind;
  let node = name;
  while (node.parent.kind === ts.SyntaxKind.QualifiedName) node = node.parent;
  const { kind } = node.parent;
  if (kind !== TypeQuery && kind !== TypeReference) return false;
  const holderOf = (type: ts.Node): ts.Node => {
    const { parent } = type;
    const isCompound = /^(Union|Intersection|Array|Tuple|Parenthesized)Type$/;
    return isCompound.test(ts.SyntaxKind[parent.kind]) ? holderOf(parent) : parent;
  };
  const named = (type: ts.Node): string | undefined =>
    ts.isTypeReferenceNode(type) ? type.typeName.getText() : undefined;
  let type = holderOf(node.parent);
  if (kind === TypeQuery) {
    if (named(type) !== "InstanceType") return false;
    type = holderOf(type);
  }
  if (type.kind === ConstructorType || type.kind === ConstructSignature) return false;
  return named(type) === undefined || INSTANCE_CONTAINERS.test(named(type)!);
}

function textOf(name: ts.Node): string {
  const { text, expression } = name as Partial<ts.Identifier & ts.ComputedPropertyName>;
  return text ?? (expression && literalText(expression)) ?? "";
}

function group<K, V>(groups: Map<K, V[]>, key: K, value: V): void {
  if (!groups.get(key)?.push(value)) groups.set(key, [value]);
}

/** @noRailsEquivalent PERMANENT */
export function memo<K, V>(read: (key: K) => V): (key: K) => V {
  const values = new Map<K, V>();
  return (key) => {
    if (!values.has(key)) values.set(key, read(key));
    return values.get(key)!;
  };
}

function mark(seen: Seen, item: unknown, step: string): boolean {
  if (!seen.has(item)) seen.set(item, new Set());
  const { size } = seen.get(item)!;
  return seen.get(item)!.add(step).size > size;
}

function isElement(node: ts.Node): boolean {
  return isAccess(node) && !ts.isPropertyAccessExpression(node);
}

function isListing(node: ts.Node): boolean {
  return ts.isCallExpression(node) && /^Object\.(values|entries)$/.test(node.expression.getText());
}

/** @noRailsEquivalent PERMANENT */
export const ITERATES =
  /^(forEach|(flatM|m)ap|filter|find\w*|some|every|reduce\w*|sort|then|catch|finally)$/;
const COMPUTES = /^(JSON\.stringify|String|Boolean|Number|Array\.isArray|structuredClone)$/;
const COPIES = /^(Array\.from|Set|Map)$/;

/** @noRailsEquivalent PERMANENT */
export function isCopied(call: Called): boolean {
  const callee = call.expression.getText();
  return COMPUTES.test(callee) || COPIES.test(callee);
}

const collected = bySource((sourceFile) => {
  const names: ts.Identifier[] = [];
  const elements: ts.Identifier[] = [];
  const made: ts.NewExpression[] = [];
  const declared = new Map<ts.Node, ts.Identifier[]>();
  const collect = (node: ts.Node): void => {
    const isNamed = /^(String|NoSub|Computed|Private)/.test(ts.SyntaxKind[node.kind]);
    if (isNamed && isMemberName(node)) names.push(node as ts.Identifier);
    if (isElement(node) || isListing(node)) elements.push(node as ts.Identifier);
    if (ts.isNewExpression(node) && staticSelf(node.expression)) made.push(node);
    if (ts.isIdentifier(node)) {
      names.push(node);
      if (isBinding(node)) group(declared, scopeOf(node), node);
    }
    node.forEachChild(collect);
  };
  collect(sourceFile);
  return { names, elements, made, declared, text: sourceFile.text };
});

function staticSelf(expression: ts.Node): ts.ClassDeclaration | undefined {
  const self = unwrapped(expression as ts.Expression);
  return self.kind === ts.SyntaxKind.ThisKeyword ? staticClass(self) : undefined;
}

/** @noRailsEquivalent PERMANENT */
export const valueFlow = bySource((sourceFile) => flowOver(sourceFile));

const linkedFlow = bySource((link: Link) =>
  memo((others: ReadonlySet<ts.Node>) => flowOver(undefined, others, link)),
);

/** @noRailsEquivalent PERMANENT */
export function flowFrom(node: ts.Node, link: Link | undefined): ReturnType<typeof flowOver> {
  const sourceFile = node.getSourceFile();
  return link ? linkedFlow(link)(importedNodes(node, link, true)) : valueFlow(sourceFile);
}

function isCarried(node: ts.Node): boolean {
  const { parent } = node;
  const { condition } = parent as Partial<ts.ConditionalExpression>;
  const { argumentExpression } = parent as Partial<ts.ElementAccessExpression>;
  if (condition === node || argumentExpression === node) return false;
  if (ts.isBinaryExpression(parent)) return !ASSIGNMENT.test(parent.operatorToken.getText());
  return /^(Await|ArrayL|Cond|ElementA)/.test(ts.SyntaxKind[parent.kind]);
}

function flowOver(
  sourceFile: ts.SourceFile | undefined,
  others: ReadonlySet<ts.Node> = new Set(),
  link?: Link,
) {
  const isLinked = (name: ts.Node): boolean => {
    if (others.has(name) || name.getSourceFile() === sourceFile) return true;
    let node = name;
    while (node.parent && !isClassNode(node.parent)) node = node.parent;
    return node.kind === ts.SyntaxKind.HeritageClause && others.has(node.parent);
  };
  const sources = new Set([
    ...(sourceFile ? [sourceFile] : []),
    ...[...others].map((node) => node.getSourceFile()),
  ]);
  const files = [...sources].map(collected);
  const names = files.flatMap((file) => file.names).filter(isLinked);
  const elements = files.flatMap((file) => file.elements).filter(isLinked);
  const made = files.flatMap((file) => file.made).filter(isLinked);

  const bindingOf = memo((name: ts.Identifier) => {
    if (name.parent && defaultName(name.parent) === name) return name;
    let found: ts.Identifier | undefined;
    const { declared } = collected(name.getSourceFile());
    for (let scope: ts.Node | undefined = name; scope && !found; scope = scope.parent) {
      found = declared.get(scope)?.find(({ text }) => text === name.text);
    }
    const { parent, propertyName = found } = (found?.parent ?? {}) as Partial<ts.BindingElement>;
    if (!link || !found || !parent) return found;
    const isTaken = found.parent.kind === ts.SyntaxKind.BindingElement;
    const isImport = /^Import/.test(ts.SyntaxKind[found.parent.kind]);
    const taken = isTaken ? (propertyName as ts.Identifier) : isImport ? name : undefined;
    return (taken && importedBinding(link)(taken)) ?? found;
  });
  const resolved = (node: ts.Node | undefined): ts.Identifier | undefined => {
    if (!node || ts.isIdentifier(node)) return node && bindingOf(node);
    const member = link && isAccess(node) ? memberOf(node) : undefined;
    return member && importedBinding(link!)(member);
  };
  const boundAs = (name: ts.Identifier): string =>
    ts.SyntaxKind[bindingOf(name)?.parent.kind ?? -1] ?? "";
  const bound = new Map<ts.Identifier | undefined, ts.Identifier[]>();
  for (const name of names) if (!isMemberName(name)) group(bound, bindingOf(name), name);
  type Key = ts.Identifier | string;
  const ids = new Map<ts.Node, number>();
  const sealed = new Set<ts.Node>();
  const memberKey = (name: string, owner: ts.Node | undefined): string => {
    if (owner && !ids.has(owner)) ids.set(owner, ids.size);
    return owner ? `.${name}@${ids.get(owner)}${sealed.has(owner) ? "!" : ""}` : `.${name}`;
  };
  const argumentsKey = (fn: ts.Node): string => memberKey("arguments", fn).slice(1);
  const calledFrom = memo((self: ts.Expression): ReadonlySet<ts.Node> => {
    const name = ts.isPropertyAccessExpression(self) ? self.name : self;
    const classes = classesNamed(self, link!);
    return new Set(classes.flatMap((cls) => [...calledStatics(cls, name, link!)]));
  });
  const classOf = (name: ts.Node | undefined): ClassNode | undefined => {
    const node = resolved(name)?.parent ?? name;
    const value = (node as Partial<ts.VariableDeclaration> | undefined)?.initializer ?? node;
    return value && isClassNode(value) ? value : undefined;
  };
  const baseOf = (node: ClassNode): ts.Expression | undefined => {
    const clause = node.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword);
    return (clause?.types[0] as ts.ExpressionWithTypeArguments | undefined)?.expression;
  };
  const rootOf = (node: ClassNode, seen = new Set<ts.Node>()): ts.Node | undefined => {
    const expression = baseOf(node);
    if (/\bassign\(\s*this\b/.test(node.getText())) return undefined;
    if (!expression || seen.has(node)) return node;
    const base = classOf(expression);
    if (base) return rootOf(base, seen.add(node));
    if (!ts.isIdentifier(expression)) return undefined;
    return /^(Import|NamespaceI|$)/.test(boundAs(expression)) ? node : undefined;
  };
  const ownerOfClass = memo((node: ClassNode | undefined) => node && rootOf(node));
  const owners = new Map<ts.Node, ts.Node | undefined>();
  const isTaken = (node: ts.Node): boolean =>
    /^ObjectB/.test(ts.SyntaxKind[(node as Partial<ts.VariableDeclaration>).name?.kind ?? -1]);
  const isPassedAlone = (use: ts.Node): boolean => {
    const { parent: call } = use;
    if (!ts.isCallExpression(call) || call.arguments.length !== 1) return false;
    const isDropped = call.parent.kind === ts.SyntaxKind.ExpressionStatement;
    return call.arguments[0] === use && ts.isIdentifier(call.expression) && isDropped;
  };
  const ownerOfParameter = (param: ts.ParameterDeclaration): ts.Node | undefined => {
    const fn = param.parent as FunctionNode;
    const { parent } = wrapping(fn);
    const isConst =
      parent.kind === ts.SyntaxKind.VariableDeclaration && /^const\b/.test(parent.parent.getText());
    const { name, modifiers } = (ts.isFunctionDeclaration(fn) ? fn : parent) as ts.ClassDeclaration;
    if (!name || !ts.isIdentifier(name) || bindingOf(name) !== name) return undefined;
    const isExported = modifiers || /^export\b/.test(parent.parent?.parent?.getText() ?? "");
    if (isExported || !(isConst || ts.isFunctionDeclaration(fn))) return undefined;
    const own = fn.parameters.filter((p) => p.name.getText() !== "this");
    const values = (bound.get(name) ?? []).flatMap((use) => {
      const { parent: call } = wrapping(use);
      if (use === name) return [];
      if (!ts.isCallExpression(call) || unwrapped(call.expression) !== use) return [undefined];
      const isSpread = call.arguments.some(({ kind }) => kind === ts.SyntaxKind.SpreadElement);
      return [isSpread ? undefined : call.arguments[own.indexOf(param)]];
    });
    const [owner, ...others] = new Set(values.map((value) => value && ownerOf(value)));
    return others.length > 0 ? undefined : owner;
  };
  const ownerOf = (receiver: ts.Node): ts.Node | undefined => {
    let node: ts.Node = unwrapped(receiver as ts.Expression);
    if (ts.isNewExpression(node)) {
      const { expression } = node;
      const isBuiltIn = /^(Weak)?(Map|Set)$/.test(expression.getText()) && !resolved(expression);
      return isBuiltIn ? node : ownerOfClass(classOf(expression));
    }
    if (node.kind === ts.SyntaxKind.ThisKeyword || node.kind === ts.SyntaxKind.SuperKeyword) {
      while (!ts.isSourceFile(node) && !isClassNode(node.parent)) {
        node = node.parent;
        const isOwn = ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node);
        if (isOwn || ts.isObjectLiteralExpression(node)) return undefined;
      }
      return ts.isSourceFile(node) ? undefined : ownerOfClass(node.parent as ClassNode);
    }
    const binding = resolved(node);
    if (!binding) return undefined;
    if (owners.has(binding)) return owners.get(binding);
    owners.set(binding, undefined);
    const { initializer, dotDotDotToken } = binding.parent as Partial<ts.ParameterDeclaration>;
    const uses = (bound.get(binding) ?? []).filter((name) => name !== binding);
    const { VariableDeclaration, SpreadAssignment, Parameter } = ts.SyntaxKind;
    const isVariable = binding.parent.kind === VariableDeclaration;
    let owner = classOf(binding) && ownerOfClass(classOf(binding));
    if (binding.parent.kind === Parameter && !initializer && !dotDotDotToken) {
      if (!uses.some(writtenFrom))
        owner = ownerOfParameter(binding.parent as ts.ParameterDeclaration);
    } else if (!owner && isVariable && initializer && !uses.some(writtenFrom)) {
      const value = unwrapped(initializer);
      const isImport = ({ parent }: ts.Node): boolean => /^Import/.test(ts.SyntaxKind[parent.kind]);
      const isHeld = uses.every(
        (use) => isAccess(use.parent) || isTaken(use.parent) || isPassedAlone(use) || isImport(use),
      );
      const isAssigned = /\bassign\(\s*this\b/.test(value.getText());
      if (!ts.isObjectLiteralExpression(value)) owner = ownerOf(value);
      else if (isHeld && !isAssigned && !value.properties.some((p) => p.kind === SpreadAssignment))
        owner = value;
      const isPrivate = ({ parent }: ts.Node): boolean =>
        isAccess(parent) && !isCalled(wrapping(parent).parent);
      if (owner === value && uses.every(isPrivate) && !/\bthis\b/.test(value.getText()))
        sealed.add(value);
    }
    owners.set(binding, owner);
    return owner;
  };
  const declaredKey = (name: ts.Identifier): string => {
    const { parent } = name.parent;
    if (name.parent.kind === ts.SyntaxKind.Parameter)
      return memberKey(textOf(name), ownerOfClass(parent.parent as ClassNode));
    if (isClassNode(parent)) return memberKey(textOf(name), ownerOfClass(parent));
    if (!ts.isObjectLiteralExpression(parent)) return `.${textOf(name)}`;
    if (ts.isCallExpression(parent.parent) && mutatedArgument(parent.parent)) {
      const [target, key] = parent.parent.arguments;
      if (key && ts.isStringLiteralLikeNode(key)) return memberKey(key.text, ownerOf(target));
    }
    const { parent: holder } = wrapping(parent);
    const binding = (holder as Partial<ts.VariableDeclaration>).name;
    const isOwned = binding && ts.isIdentifier(binding) && ownerOf(binding) === parent;
    return memberKey(textOf(name), isOwned ? parent : undefined);
  };
  const isShared = (name: ts.Identifier): boolean => {
    const { parent } = name;
    const { modifiers } = parent as ts.ParameterDeclaration;
    if (parent.kind === ts.SyntaxKind.Parameter) return (modifiers?.length ?? 0) > 0;
    return ts.isModuleBlock(scopeOf(name));
  };
  const keyOf: (node: ts.Node | undefined) => Key | undefined = memo((node) => {
    if (!node) return undefined;
    if (isAccess(node)) {
      const { argumentExpression: at } = node as ts.ElementAccessExpression;
      if (at?.kind === ts.SyntaxKind.NumericLiteral) return undefined;
      const exported = resolved(node);
      if (exported) return exported;
      return memberKey(accessName(node) ?? "", ownerOf(node.expression));
    }
    if (isListing(node)) return memberKey("", ownerOf((node as ts.CallExpression).arguments[0]));
    const name = node as ts.Identifier;
    if (isMemberName(node)) return isAccess(node.parent) ? keyOf(node.parent) : declaredKey(name);
    if (!ts.isIdentifier(node)) return undefined;
    const binding = bindingOf(name);
    if (!binding && name.text === "arguments") {
      let fn: ts.Node = name;
      while (fn.parent && (!isFunction(fn) || ts.isArrowFunction(fn))) fn = fn.parent;
      return argumentsKey(fn);
    }
    return binding && isShared(binding) ? declaredKey(binding) : (binding ?? name.text);
  });
  const byKey = new Map<Key, ts.Identifier[]>();
  const index = (key: Key, name: ts.Identifier): void => group(byKey, key, name);
  for (const name of [...names, ...elements]) {
    if (keyOf(name) !== undefined) index(keyOf(name)!, name);
    const { kind } = name.parent;
    const { propertyName } = name.parent as Partial<ts.BindingElement>;
    if (kind === ts.SyntaxKind.ShorthandPropertyAssignment) index(declaredKey(name), name);
    if (kind === ts.SyntaxKind.BindingElement && !propertyName && isBinding(name))
      index(`.${name.text}`, name);
  }
  const members = [...byKey.keys()].flatMap((key) =>
    typeof key === "string" && key.startsWith(".") ? [[key, ...key.split("@")]] : [],
  );
  const usesOf = memo((key: Key | undefined): readonly ts.Identifier[] => {
    if (typeof key !== "string" || !key.startsWith(".")) return byKey.get(key ?? "") ?? [];
    const [name, id] = key.split("@");
    const matching = members.filter(
      ([, other, owner]) =>
        (other === name || other === "." || name === ".") &&
        (owner === id || (!(owner && id) && !/!$/.test(`${owner ?? id}`))),
    );
    return [...new Set(matching.flatMap(([other]) => byKey.get(other)!))];
  });
  const useNode = (name: ts.Identifier): ts.Node =>
    isMemberName(name) && isAccess(name.parent) ? name.parent : name;

  const constructorsOf = (node: ClassNode, seen = new Set<ts.Node>()): FunctionNode[] => {
    const own = (node.members as readonly ts.Node[]).filter(
      (member): member is FunctionNode => member.kind === ts.SyntaxKind.Constructor,
    );
    const base = classOf(baseOf(node));
    if (own.length > 0 || !base || seen.has(node)) return own;
    return constructorsOf(base, seen.add(node));
  };
  const selfConstructors = memo((self: ts.Node): FunctionNode[] => {
    const cls = staticSelf(self);
    const classes = cls && link ? heirsOf(link)(cls) : cls ? [cls] : [];
    return [...new Set(classes.flatMap((heir) => constructorsOf(heir)))];
  });
  const functionsOf: (callee: ts.Node) => FunctionNode[] = memo((callee) => {
    const direct = unwrapped(callee as ts.Expression);
    if (direct.kind === ts.SyntaxKind.ThisKeyword) return selfConstructors(direct);
    if (isClassNode(direct)) return constructorsOf(direct);
    if (isFunction(direct)) return [direct];
    const known = resolved(direct)?.parent;
    if (known && isClassNode(known)) return constructorsOf(known);
    if (known && isFunction(known) && !known.name) return [known];
    return usesOf(keyOf(direct)).flatMap((name) => {
      const { parent } = name;
      const written = writtenFrom(useNode(name))?.value as ts.Expression | undefined;
      if (written && isFunction(unwrapped(written))) return functionsOf(written);
      if ((parent as Partial<ts.NamedMemberBase>).name !== name || isAccess(parent)) return [];
      if (isFunction(parent)) return [parent];
      const isShorthand = parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment;
      if (isShorthand && keyOf(name) !== keyOf(direct)) return functionsOf(name);
      const { initializer } = parent as Partial<ts.PropertyDeclaration>;
      const value = initializer ? unwrapped(initializer) : parent;
      return isFunction(value) ? [value] : isClassNode(value) ? constructorsOf(value) : [];
    });
  });

  const callsOf = (fn: ts.Node, seen = new Set<unknown>()): Reference[] => {
    if (seen.has(fn)) return [];
    seen.add(fn);
    const named = (name: ts.Node | undefined): Reference[] => {
      const key = keyOf(name);
      if (seen.has(key)) return [];
      seen.add(key);
      return usesOf(key).flatMap((use) => {
        const { parent } = use;
        if (parent.kind === ts.SyntaxKind.BindingElement)
          return named((parent as ts.BindingElement).name);
        if (isAccess(parent) && parent.expression !== use)
          return writtenFrom(parent) ? [] : callsOf(parent, seen);
        const heir = parent.parent?.parent;
        if (ts.isExpressionWithTypeArguments(parent) && isClassNode(heir)) {
          const [constructor] = constructorsOf(heir);
          if (constructor?.parent !== heir) return callsOf(heir, seen);
          const { SuperKeyword } = ts.SyntaxKind;
          const calls = nodesIn(constructor).filter(isCalled);
          return calls.flatMap((c) => (c.expression.kind === SuperKeyword ? { call: c } : []));
        }
        if ((parent as Partial<ts.NamedMemberBase>).name !== use) return callsOf(use, seen);
        return parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment ? [{}] : [];
      });
    };
    const namedIn = (name: ts.Node | undefined): Reference[] =>
      /Pattern$|List$/.test(ts.SyntaxKind[name?.kind ?? -1] ?? "")
        ? namesIn(nodesIn(name!)).filter(isBinding).flatMap(named)
        : named(name);
    const declared = isFunction(fn) || isClassNode(fn) ? (fn.name ?? defaultName(fn)) : undefined;
    const isConstructor = fn.kind === ts.SyntaxKind.Constructor;
    const own = isConstructor ? callsOf(fn.parent, seen) : named(declared);
    if (isConstructor)
      for (const call of made)
        if (selfConstructors(call.expression).includes(fn as FunctionNode)) own.push({ call });
    let node = wrapping(fn);
    while (isCarried(node)) node = wrapping(node.parent);
    const { parent } = node;
    if (isCalled(parent)) {
      const at = argumentsOf(parent).indexOf(node);
      const params = functionsOf(parent.expression).map(({ parameters }) => parameters[at]);
      if (at !== -1 && params.length > 0)
        return [...own, ...params.flatMap((p) => namedIn(p?.name))];
      if (parent.expression === node) return [...own, { call: parent }];
      const callee = unwrapped(parent.expression);
      const isDropped = wrapping(parent).parent.kind === ts.SyntaxKind.ExpressionStatement;
      const isKnown = isDropped && (!isAccess(callee) || ITERATES.test(accessName(callee) ?? ""));
      return [...own, { call: parent, callback: node }, ...(isKnown ? [] : [{}])];
    }
    if (isAccess(parent) && ["call", "apply", "bind"].includes(accessName(parent) ?? "")) {
      const outer = wrapping(parent).parent;
      const isBound = accessName(parent) === "bind";
      return isCalled(outer) && !isBound ? [...own, { call: outer, callback: parent }] : [{}];
    }
    if (ts.isBinaryExpression(parent) && writtenFrom(parent.left)?.value === node) {
      const isPattern = ts.isArrayLiteralExpression(parent.left);
      const targets = isPattern
        ? nodesIn(parent.left).filter((target) => writtenFrom(target)?.value === node)
        : [parent.left];
      const uses = targets.flatMap((target) => usesOf(keyOf(target)));
      return [...own, ...uses.flatMap((use) => callsOf(useNode(use), seen))];
    }
    const outer = isAccess(parent) ? wrapping(parent).parent : parent;
    if (outer !== parent && isCalled(outer) && ITERATES.test(accessName(parent) ?? "")) {
      const each = argumentsOf(outer).flatMap(functionsOf);
      const params = each.flatMap(({ parameters }) => [...parameters]);
      return [...own, ...params.flatMap(({ name }) => namedIn(name))];
    }
    if (parent.kind === ts.SyntaxKind.ForOfStatement)
      return [...own, ...namedIn((parent as ts.ForOfStatement).initializer)];
    if (isAccess(parent) && isElement(node)) return own;
    if (parent.kind === ts.SyntaxKind.ReturnStatement || ts.isArrowFunction(parent)) {
      let outer: ts.Node = parent;
      while (!isFunction(outer) && !ts.isSourceFile(outer)) outer = outer.parent;
      const calls = isFunction(outer) ? callsOf(outer, seen) : [];
      own.push(
        ...calls.flatMap(({ call, callback }) => (callback || !call ? [] : callsOf(call, seen))),
      );
    }
    const { name, initializer } = parent as Partial<ts.PropertyDeclaration>;
    const isInitial = initializer === node;
    if (isInitial) own.push(...namedIn(name));
    const member = (isInitial ? parent : fn) as ts.PropertyAssignment;
    if (ts.isObjectLiteralExpression(member.parent)) {
      const isOwned = declaredKey(member.name as ts.Identifier).includes("@");
      return isOwned || isTaken(wrapping(member.parent).parent) ? own : [...own, {}];
    }
    const isValue = /^(Identifier|Arrow|(Prop|Elem)\w+AccessE|(Function|Class)E)/;
    const isIgnored = /^(TypeQuery|ExportS|ExpressionStatement)/.test(ts.SyntaxKind[parent.kind]);
    if (isInitial || isIgnored || !isValue.test(ts.SyntaxKind[fn.kind])) return own;
    return [...own, {}];
  };

  const referencesTo = memo((fn: ts.Node) => callsOf(fn));
  const isClass = (name: ts.Identifier): boolean =>
    /^ClassD/.test(boundAs(name)) ||
    (/^(Import|NamespaceI|$)/.test(boundAs(name)) && /^[A-Z]/.test(name.text));

  const isModule = (node: ts.Node): boolean =>
    ts.isIdentifier(node)
      ? boundAs(node) === "NamespaceImport"
      : ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
  const hasModules = link && files.some(({ text }) => /\bimport\s*\(|\*\s*as\b/.test(text));
  const modules = new Map<ts.Node, readonly ts.Node[]>();
  const modulesOf = (node: ts.Node): readonly ts.Node[] => {
    if (modules.has(node)) return modules.get(node)!;
    modules.set(node, []);
    modules.set(node, [...reaching(node).nodes].filter(isModule));
    return modules.get(node)!;
  };
  const classed = new Set<ts.Node>();
  const writtenIn = memo(writtenFrom);
  const isReached = memo((use: ts.Node): boolean => {
    const { parent } = wrapping(use);
    return isAccess(parent) || isCalled(parent);
  });
  const reaching = (value: ts.Node, deep = false, seen: Seen = new Map()): Reached => {
    const nodes = new Set<ts.Node>();
    const classes: Reached["classes"] = [];
    let self = link && memberAround(value);
    let origin: ts.Node | undefined;
    const isSeen = (item: unknown, deep: boolean, step: string): boolean => {
      const at = [origin, self].map((node) => (node ? memberKey("", node) : "")).join();
      return !(mark(seen, item, step + at) || (deep && mark(seen, item, `${step} deep${at}`)));
    };
    const isSelf = (call: Called, fn: ts.Node): boolean => {
      const callee = unwrapped(call.expression);
      const { parent: holder } = wrapping(fn);
      const method = ts.isPropertyDeclaration(holder) ? holder : fn;
      const called = origin ?? method;
      if (!staticClass(fn)) origin = undefined;
      if (staticSelf(callee)) {
        origin = fn;
        return true;
      }
      if (!link || !isAccess(callee) || !ts.isClassDeclaration(method.parent)) return true;
      if (!isCallable(callee, method as ts.ClassElement, link)) return false;
      const isOwn = isOwnCall(callee);
      origin = isOwn && accessName(callee) !== undefined ? called : undefined;
      if (called.kind === ts.SyntaxKind.Constructor) {
        origin = called;
        const classes = isOwn ? [] : classesNamed(callee.expression, link);
        return classes.length === 0 || classes.some((cls) => isMadeFrom(cls, called));
      }
      const reached = isOwn ? undefined : calledFrom(unwrapped(callee.expression));
      return !reached?.size || reached.has(called);
    };
    const isMadeFrom = (cls: ClassNode, constructor: ts.Node): boolean =>
      constructorsOf(cls).includes(constructor as FunctionNode) &&
      (!self || isRunOn(cls, self, link!));
    const isOwnCall = (callee: ts.Node): boolean => {
      const { expression: holder = callee } = callee as Partial<ts.PropertyAccessExpression>;
      const values = isAccess(callee) && link ? valuesOf(link)(holder) : [callee];
      return values.some(({ kind }) => /^(This|Super)K/.test(ts.SyntaxKind[kind]));
    };
    const visitAll = (values: readonly (ts.Node | undefined)[], deep: boolean): void => {
      for (const node of values) if (node) visit(node, deep);
    };
    const takenFrom = (arg: ts.Node, key: string | undefined): ts.Node | undefined => {
      const { properties } = unwrapped(arg as ts.Expression) as Partial<ts.ObjectLiteralExpression>;
      if (!key || !properties?.every((property) => lastName(property) !== undefined)) return arg;
      return properties.find((property) => lastName(property) === key);
    };
    const visitArguments = (param: ts.ParameterDeclaration, deep: boolean, key?: string): void => {
      const fn = param.parent as FunctionNode;
      const own = fn.parameters.filter((p) => p.name.getText() !== "this");
      const at = own.indexOf(param);
      const outer = [origin, self] as const;
      const isConstructor = fn.kind === ts.SyntaxKind.Constructor;
      const isConstructed = ({ kind, expression }: Called): boolean =>
        kind === ts.SyntaxKind.NewExpression || expression.kind === ts.SyntaxKind.SuperKeyword;
      for (const use of fn.kind === ts.SyntaxKind.SetAccessor ? usesOf(keyOf(fn.name)) : []) {
        const written = writtenFrom(useNode(use));
        const { name: key, initializer } = use.parent as Partial<ts.PropertyAssignment>;
        if (!written && !(key === use && ts.isPropertyAssignment(use.parent))) continue;
        if (written && self && !isRunBy(link!)(useNode(use))(self)) continue;
        if (link && !isOwnCall(useNode(use))) self = memberAround(use);
        visitAll([written ? written.value : initializer], deep || written?.nested === true);
        [origin, self] = outer;
      }
      for (const source of fn.kind === ts.SyntaxKind.SetAccessor && link
        ? assignsTo(fn, link)
        : []) {
        self = memberAround(source);
        visit(source, true);
        [origin, self] = outer;
      }
      const { parent: holder } = wrapping(fn);
      const member = ts.isPropertyDeclaration(holder) ? holder : fn;
      for (const source of link ? handedTo(member as ts.ClassElement, link) : []) {
        self = memberAround(source);
        visit(source, deep);
        [origin, self] = outer;
      }
      for (const { call, callback } of referencesTo(fn)) {
        if (!call) classes.push({ node: fn, instance: false });
        if (!call || !isSelf(call, fn)) continue;
        if (self && !isRunBy(link!)(call)(self)) continue;
        if (link && !isOwnCall(unwrapped(call.expression))) self = memberAround(call);
        const args = argumentsOf(call);
        const isSpread = args.some((arg) => arg.kind === ts.SyntaxKind.SpreadElement);
        if (callback) {
          const callee = unwrapped(call.expression);
          const others = args.filter((arg) => arg !== callback);
          visitAll(isAccess(callee) ? [callee.expression, ...others] : others, true);
        } else if (isSpread || param.dotDotDotToken || (isConstructor && !isConstructed(call)))
          visitAll(args, true);
        else {
          visitAll([args[at] && takenFrom(args[at], key)], deep);
          if (args[at]) pushExports(args[at], key);
        }
        [origin, self] = outer;
      }
      [origin, self] = outer;
    };
    const pushExports = (holder: ts.Node, name: string | undefined, isListed = false): void => {
      if (!hasModules || (name === undefined && !isListed)) return;
      for (const module of modulesOf(holder)) {
        for (const key of isListed ? exportsOf(module, link) : [name!]) {
          const node = exportOf(module, key, link);
          if (node) classes.push({ node, instance: false });
        }
      }
    };
    const visitDeclared = (name: ts.Node, deep: boolean): void => {
      let node = name.parent;
      const { propertyName, parent: pattern } = node as ts.BindingElement;
      if (/^ObjectB/.test(ts.SyntaxKind[pattern?.kind])) {
        const { initializer: source } = pattern.parent as ts.VariableDeclaration;
        const key = textOf(propertyName ?? name);
        if (source) pushExports(source, key);
        follow(memberKey(key, source && ownerOf(source)), deep);
      }
      for (; isPattern(node); node = node.parent)
        visitAll([(node as Partial<ts.BindingElement>).initializer], deep);
      const { initializer, type, members, constraint } = node as Partial<
        ts.PropertyDeclaration & ts.InterfaceDeclaration & ts.TypeParameterDeclaration
      >;
      if (isFunction(node)) return visitAll(returnsOf(node), deep);
      if (isClassNode(node)) return;
      visitAll([initializer, type, constraint, ...((members ?? []) as readonly ts.Node[])], deep);
      if (node.kind === ts.SyntaxKind.Parameter)
        visitArguments(
          node as ts.ParameterDeclaration,
          deep,
          pattern?.parent === node ? textOf(propertyName ?? name) : undefined,
        );
      if (node.parent.kind === ts.SyntaxKind.CatchClause)
        classes.push({ node: node.parent.parent, instance: false });
      const loop = node.parent.parent as ts.ForOfStatement;
      if (loop?.kind === ts.SyntaxKind.ForOfStatement && loop.initializer === node.parent)
        visit(loop.expression, true);
    };
    const visitWrites = (use: ts.Node, deep: boolean): void => {
      if (!writtenIn(use) && !(deep && isReached(use))) return;
      if (isSeen(use, deep, "write")) return;
      const written = writtenFrom(use);
      if (written) visit(written.value, deep || written.nested);
      const { name: taken } = use.parent as Partial<ts.PropertyAssignment>;
      if (written?.nested && taken) {
        follow(`.${textOf(taken)}`, deep);
        pushExports(written.value, textOf(taken));
      }
      if (!deep) return;
      let node = use;
      for (; ; node = node.parent) {
        const { parent } = node;
        if (isWrapped(parent)) continue;
        if (isAccess(parent) && parent.expression === node) continue;
        if (!isCalled(parent)) break;
        const args = argumentsOf(parent);
        if (parent.expression === node) {
          if (node === use) return;
          visitAll(args, true);
          continue;
        }
        const functions = node === use ? functionsOf(parent.expression) : [];
        for (const { parameters } of functions) {
          const param = parameters[args.indexOf(node)];
          for (const name of param ? usesOf(keyOf(param.name)) : [])
            if (!isBinding(name)) visitWrites(name, true);
        }
        if (functions.length === 0 && node === use) visitAll(args, true);
        return;
      }
      if (node !== use && writtenFrom(node)) {
        nodes.add(node);
        visit(writtenFrom(node)!.value, true);
      }
    };
    const follow = (key: Key, deep: boolean): void => {
      if (isSeen(key, deep, "follow")) return;
      for (const name of usesOf(key)) {
        const { parent } = name;
        const isShorthand = parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment;
        const { objectAssignmentInitializer } = parent as Partial<ts.ShorthandPropertyAssignment>;
        visitAll([objectAssignmentInitializer], deep);
        if (isShorthand && keyOf(name) !== key) visit(name, deep);
        else if ((parent as Partial<ts.NamedMemberBase>).name === name && !isAccess(parent)) {
          if (!isShorthand && (isBinding(name) || isMemberName(name))) visitDeclared(name, deep);
          if (isShorthand) visitWrites(name, deep);
        } else if (!isMemberName(name) || isAccess(parent)) visitWrites(useNode(name), deep);
      }
    };
    const visit = (node: ts.Node, deep: boolean): void => {
      if (isSeen(node, deep, "visit")) return;
      nodes.add(node);
      if (isFunction(node)) return visitAll(returnsOf(node), true);
      const { ThisKeyword, ConditionalExpression, HeritageClause } = ts.SyntaxKind;
      if (node.kind === HeritageClause) return;
      if (node.kind === ThisKeyword) classes.push({ node, instance: false });
      if (ts.isIdentifier(node)) {
        if (/^(Import|NamespaceI|Class|$)/.test(boundAs(node)))
          for (const at of [node, resolved(node) ?? node])
            classes.push({ node: at, instance: isInstanceType(node) });
        if (!isClass(node)) follow(keyOf(node)!, deep);
        return;
      }
      if (isAccess(node)) {
        if (ts.isPropertyAccessExpression(node)) classes.push({ node, instance: false });
        const direct = resolved(node);
        if (direct) classes.push({ node: direct, instance: false });
        else pushExports(node.expression, accessName(node), accessName(node) === undefined);
        if (accessName(node) === "constructor" && !classed.has(node)) {
          classed.add(node);
          const held = reaching(node.expression).classes.map((c) => ({ ...c, instance: false }));
          classes.push(...held);
          classed.delete(node);
        }
        visit(node.expression, true);
        if (keyOf(node)) follow(keyOf(node)!, deep);
        return;
      }
      if (isCalled(node)) {
        const functions = ts.isCallExpression(node) ? functionsOf(node.expression) : [];
        if (functions.length > 0) return visitAll(functions.flatMap(returnsOf), deep);
        if (isListing(node)) {
          follow(keyOf(node)!, deep);
          pushExports((node as ts.CallExpression).arguments[0], undefined, true);
        }
      }
      if (node.kind === ConditionalExpression) {
        const { whenTrue, whenFalse } = node as ts.ConditionalExpression;
        return visitAll([whenTrue, whenFalse], deep);
      }
      const isSame = isWrapped(node) || /^Binary|^Await|Type$/.test(ts.SyntaxKind[node.kind]);
      node.forEachChild((child) => {
        if ((node as Partial<ts.PropertyAssignment>).name !== child) visit(child, deep || !isSame);
      });
    };
    if (value.kind === ts.SyntaxKind.BindingElement) {
      visitDeclared((value as ts.BindingElement).name!, false);
    } else if (ts.isObjectLiteralExpression(value.parent)) {
      visitAll([writtenFrom(value.parent)?.value], false);
    } else visit(value, deep);
    return { nodes, classes };
  };

  const callbacksOf = memo((arg: ts.Node): FunctionNode[] => {
    const functions = functionsOf(arg);
    if (!ts.isIdentifier(arg)) return functions;
    return [...new Set([...functions, ...[...reaching(arg).nodes].filter(isFunction)])];
  });
  const calledIn = memo((call: Called): FunctionNode[] => {
    const functions = functionsOf(call.expression);
    const param = resolved(call.expression)?.parent as ts.ParameterDeclaration | undefined;
    if (functions.length > 0 || param?.kind !== ts.SyntaxKind.Parameter) return functions;
    const fn = param.parent as FunctionNode;
    const passed = referencesTo(fn).map(({ call, callback }) => {
      const arg = call && !callback && argumentsOf(call)[fn.parameters.indexOf(param)];
      return arg ? functionsOf(arg) : [];
    });
    return passed.every(({ length }) => length > 0) ? passed.flat() : [];
  });
  const unchanged: Seen = new Map();
  const isChangedLater = (list: ts.Node, holder?: ts.Node): boolean => {
    let changed = false;
    const marked: [item: unknown, step: string][] = [];
    const isNew = (item: unknown, step: string): boolean =>
      mark(unchanged, item, step) && marked.push([item, step]) > 0;
    const pending: [ts.Node, Kind][] = [];
    const holdKey = (key: Key | undefined, kind: Kind, isKept = false): void => {
      if (key === undefined || !isNew(key, `key ${kind}${isKept ? " kept" : ""}`)) return;
      for (const name of usesOf(key)) {
        const user = isKept && link ? memberAround(name) : undefined;
        if (user && !isRun(link!)(user)) continue;
        const { parent } = name;
        const element = parent as ts.BindingElement;
        const { propertyName, name: member, initializer: into = member } = element;
        const isTaken = propertyName === name || keyOf(name) !== key;
        if (member === name && into && writtenFrom(into)) hold(into, kind);
        if (parent.kind === ts.SyntaxKind.BindingElement && isTaken) {
          hold(member!, kind);
        } else if (parent.kind === ts.SyntaxKind.SetAccessor) {
          hold((parent as ts.SetAccessorDeclaration).parameters[0].name, kind);
        } else if (isAccess(parent) || member !== name) {
          if (!isMemberName(name) || isAccess(parent))
            pending.push([useNode(name), isListing(name) ? "box" : kind]);
        } else if (parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment) {
          if (keyOf(name) === key) pending.push([name, kind]);
        }
      }
    };
    const hold = (target: ts.Node, kind: Kind, isKept = false): void => {
      const node = unwrapped(target as ts.Expression);
      const key = keyOf(node);
      if (key !== undefined) return holdKey(key, kind, isKept);
      if (isAccess(node)) return hold(node.expression, "box");
      if (kind === "list") return;
      node.forEachChild((child) => {
        const { name } = child as Partial<ts.BindingElement>;
        if (name && /^(BindingE|VariableD|ShorthandP)/.test(ts.SyntaxKind[child.kind]))
          hold(name, "any");
        else if (ts.isPropertyAssignment(child)) hold(child.initializer, "any");
        else if (ts.isArrayLiteralExpression(node)) hold(child, "any");
      });
    };
    const isHiddenFunction = (callee: ts.Node): boolean => {
      const node = unwrapped(callee as ts.Expression);
      if (functionsOf(node).length > 0) return false;
      if (ts.isIdentifier(node)) return !/^(Import|NamespaceI|$)/.test(boundAs(node));
      if (isAccess(node) && /^(call|apply|bind)$/.test(accessName(node) ?? ""))
        return isHiddenFunction(node.expression) || functionsOf(node.expression).length > 0;
      const isWritten = usesOf(keyOf(node)).some((use) => writtenFrom(useNode(use)));
      return isWritten || /^(Cond|Await|Call|Binary|Element)/.test(ts.SyntaxKind[node.kind]);
    };
    const holdCallbacks = (args: readonly ts.Node[]): void => {
      for (const { parameters } of args.flatMap(callbacksOf))
        for (const param of parameters) hold(param.name, "any");
    };
    const pass = (call: Called, arg: ts.Node, kind: Kind): void => {
      if (kind !== "box" && mutatedArgument(call) === arg) return void (changed = true);
      const args = argumentsOf(call);
      const functions = calledIn(call);
      for (const fn of functions) {
        const { parameters } = fn;
        const own = parameters.filter((p) => p.name.getText() !== "this");
        const at = args.indexOf(arg);
        const isSpread = arg.kind === ts.SyntaxKind.SpreadElement;
        for (const name of usesOf(argumentsKey(fn))) {
          const { parent: use } = wrapping(name);
          const { elements } = ((use as Partial<ts.VariableDeclaration>).name ??
            {}) as Partial<ts.ArrayBindingPattern>;
          if (!isSpread && elements) {
            for (const [i, { name: taken, dotDotDotToken }] of [...elements].entries())
              if (taken && (i === at || (dotDotDotToken && i < at)))
                hold(taken, dotDotDotToken ? "box" : kind);
            continue;
          }
          const { argumentExpression: index } = use as Partial<ts.ElementAccessExpression>;
          const isAt = index?.kind === ts.SyntaxKind.NumericLiteral && !isSpread;
          if (isAt && +index.getText() === at) pending.push([use, kind]);
          else if (!isAt && accessName(use) !== "length") pending.push([name, "box"]);
        }
        for (const param of isSpread ? own.slice(at) : [own[at] ?? own.at(-1)]) {
          if (param?.dotDotDotToken) hold(param.name, "box");
          else if (param && (isSpread || own[at])) hold(param.name, kind);
        }
      }
      if (functions.length > 0) return;
      const callee = unwrapped(call.expression);
      if (isHiddenFunction(callee)) return void (changed = true);
      const copies = COPIES.test(callee.getText());
      if (COMPUTES.test(callee.getText()) || (copies && kind === "list")) return;
      holdCallbacks(args.filter((other) => other !== arg));
      if (copies) return void pending.push([call, "box"]);
      if (isAccess(callee) && !isCalled(unwrapped(callee.expression)))
        hold(callee.expression, "box");
      pending.push([call, "any"]);
    };
    const isUnpacked = (literal: ts.Node): boolean => {
      const node = wrapping(literal);
      const params = isCalled(node.parent)
        ? functionsOf(node.parent.expression).map(
            ({ parameters }) => parameters[argumentsOf(node.parent as Called).indexOf(node)],
          )
        : [];
      return params.length > 0 && params.every((param) => param && isTaken(param));
    };
    const returned = (fn: FunctionNode, kind: Kind): void => {
      if (fn.kind === ts.SyntaxKind.GetAccessor) holdKey(keyOf(fn.name), kind);
      for (const { call, callback } of callsOf(fn))
        if (call) pending.push([call, callback ? "any" : kind]);
    };
    const flow = (node: ts.Node, kind: Kind): void => {
      const { parent } = node;
      if (isWrapped(parent)) return void pending.push([parent, kind]);
      if (isAccess(parent)) {
        if (parent.expression !== node) return;
        const outer = wrapping(parent).parent;
        const called =
          isCalled(outer) && unwrapped(outer.expression) === parent ? outer : undefined;
        const isUnnamed = kind === "list" && called && accessName(parent) === undefined;
        const isWritten = isElement(parent) && writtenFrom(parent) !== undefined;
        if (kind !== "box" && (isMutation(parent) || isUnnamed || isWritten)) {
          changed = true;
        } else if (kind !== "list") {
          const args = called ? argumentsOf(called) : [];
          holdCallbacks(args);
          if (ITERATES.test(accessName(parent) ?? "")) changed ||= args.some(isHiddenFunction);
          pending.push([called ?? parent, "any"]);
        } else if (called && /^(then|catch|finally)$/.test(accessName(parent) ?? "")) {
          const isThen = accessName(parent) === "then";
          for (const { parameters } of isThen ? argumentsOf(called).flatMap(callbacksOf) : [])
            if (parameters[0]) hold(parameters[0].name, kind);
          pending.push([called, isThen ? "box" : kind]);
        }
        return;
      }
      if (isCalled(parent)) return pass(parent, node, kind);
      if (ts.isArrowFunction(parent) && parent.body === node) return returned(parent, kind);
      if (ts.isBinaryExpression(parent)) {
        const operator = parent.operatorToken.getText();
        if (ASSIGNMENT.test(operator)) {
          if (parent.left === node) return;
          const { expression: self } = unwrapped(parent.left) as Partial<ts.AsExpression>;
          hold(parent.left, kind, self?.kind === ts.SyntaxKind.ThisKeyword);
        } else if (!/^(\|\||\?\?|&&|,)$/.test(operator)) return;
        else if (/^(&&|,)$/.test(operator) && parent.left === node) return;
        return void pending.push([parent, kind]);
      }
      const { initializer, name } = parent as Partial<ts.PropertyDeclaration>;
      switch (parent.kind) {
        case ts.SyntaxKind.TemplateSpan:
          return void (changed ||= /^Tagged/.test(ts.SyntaxKind[parent.parent.parent.kind]));
        case ts.SyntaxKind.YieldExpression:
        case ts.SyntaxKind.ReturnStatement: {
          let fn: ts.Node = parent;
          while (!isFunction(fn) && !ts.isSourceFile(fn)) fn = fn.parent;
          const isEach = parent.kind === ts.SyntaxKind.YieldExpression;
          return isFunction(fn) ? returned(fn, isEach ? "box" : kind) : undefined;
        }
        case ts.SyntaxKind.VariableDeclaration:
        case ts.SyntaxKind.Parameter:
        case ts.SyntaxKind.BindingElement:
        case ts.SyntaxKind.PropertyDeclaration:
          return initializer === node ? hold(name!, kind) : undefined;
        case ts.SyntaxKind.ShorthandPropertyAssignment:
        case ts.SyntaxKind.PropertyAssignment:
          if (name !== node && initializer !== node) return hold(name!, kind);
          if (!isUnpacked(parent.parent)) holdKey(declaredKey(name as ts.Identifier), kind);
          return void pending.push([parent.parent, "box"]);
        case ts.SyntaxKind.ArrayLiteralExpression:
          return void pending.push([parent, "box"]);
        case ts.SyntaxKind.SpreadElement:
        case ts.SyntaxKind.SpreadAssignment:
          return kind === "list" ? undefined : void pending.push([parent, "any"]);
        case ts.SyntaxKind.ObjectLiteralExpression:
        case ts.SyntaxKind.AwaitExpression:
          return void pending.push([parent, kind]);
        case ts.SyntaxKind.ThrowStatement:
          return void (changed = true);
        case ts.SyntaxKind.ConditionalExpression:
          if ((parent as ts.ConditionalExpression).condition !== node) pending.push([parent, kind]);
          return;
        case ts.SyntaxKind.ForOfStatement:
          if ((parent as ts.ForOfStatement).expression === node && kind !== "list")
            hold((parent as ts.ForOfStatement).initializer, "any");
      }
    };
    if (holder) hold(holder, "list");
    else pending.push([list, "list"]);
    for (let next = pending.pop(); next && !changed; next = pending.pop()) {
      if (isNew(...next)) flow(...next);
    }
    if (changed) for (const [item, step] of marked) unchanged.get(item)!.delete(step);
    return changed;
  };

  return {
    uses: (name: ts.Identifier) => usesOf(keyOf(name)),
    isVariable: (root: ts.Identifier) => !/^(Import|NamespaceI|ClassD|$)/.test(boundAs(root)),
    reaching,
    isChangedLater,
  };
}
