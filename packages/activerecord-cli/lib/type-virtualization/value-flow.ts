import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import {
  accessName,
  ASSIGNMENT,
  isAccess,
  isBinding as isBindingName,
  isMemberName,
  isMutation,
  isWrapped,
  mutatedArgument,
  nodesIn,
  unwrapped,
  wrapping,
} from "./walker.js";

type FunctionNode = ts.Node & {
  name?: ts.Node;
  type?: ts.TypeNode;
  parameters: readonly ts.ParameterDeclaration[];
  body?: ts.Node;
};
type Called = ts.CallExpression | ts.NewExpression | ts.TaggedTemplateExpression;
type ClassNode = ts.ClassDeclaration | ts.ClassExpression;
type Kind = "list" | "box" | "any";
type Seen = Map<unknown, Set<string>>;

/** @noRailsEquivalent PERMANENT */
export interface Reached {
  nodes: ReadonlySet<ts.Node>;
  classes: readonly { node: ts.Node; instance: boolean }[];
}

interface Reference {
  call: Called;
  callback?: ts.Node;
}

function isBinding(node: ts.Identifier): boolean {
  return !isMemberName(node) && isBindingName(node);
}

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

function isTagged(node: ts.Node): node is ts.TaggedTemplateExpression {
  return node.kind === ts.SyntaxKind.TaggedTemplateExpression;
}

function calleeOf(call: Called): ts.Expression {
  return isTagged(call) ? call.tag : call.expression;
}

function argumentsOf(call: Called): readonly ts.Node[] {
  if (!isTagged(call)) return call.arguments ?? [];
  const { templateSpans } = call.template as Partial<ts.TemplateExpression>;
  return [call.template, ...(templateSpans ?? []).map(({ expression }) => expression)];
}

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

function writtenFrom(target: ts.Node): { value: ts.Node; nested: boolean } | undefined {
  let node = target;
  for (let nested = false; ; node = node.parent) {
    const { parent } = node;
    if (ts.isBinaryExpression(parent) && parent.left === node) {
      return ASSIGNMENT.test(parent.operatorToken.getText())
        ? { value: parent.right, nested }
        : undefined;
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

function returnsOf(fn: FunctionNode): ts.Node[] {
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

function group<K, V>(groups: Map<K, V[]>, key: K, value: V): void {
  if (!groups.get(key)?.push(value)) groups.set(key, [value]);
}

function memo<K, V>(read: (key: K) => V): (key: K) => V {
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

function isListing(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && /^Object\.(values|entries)$/.test(node.expression.getText());
}

const COMPUTES = /^(JSON\.stringify|String|Boolean|Number|Array\.isArray|structuredClone)$/;
const COPIES = /^(Array\.from|Set|Map)$/;

/** @noRailsEquivalent PERMANENT */
export function isCopied(call: Called): boolean {
  const callee = calleeOf(call).getText();
  return COMPUTES.test(callee) || COPIES.test(callee);
}

/** @noRailsEquivalent PERMANENT */
export const valueFlow = bySource((sourceFile) => {
  const names: ts.Identifier[] = [];
  const elements: ts.Identifier[] = [];
  const declared = new Map<ts.Node, Map<string, ts.Identifier>>();
  const collect = (node: ts.Node): void => {
    const isNamed = ts.isStringLiteralLikeNode(node) && isMemberName(node);
    if (isNamed || node.kind === ts.SyntaxKind.PrivateIdentifier) names.push(node as ts.Identifier);
    if (isElement(node) || isListing(node)) elements.push(node as ts.Node as ts.Identifier);
    if (ts.isIdentifier(node)) {
      names.push(node);
      if (isBinding(node)) {
        const scope = scopeOf(node);
        if (!declared.has(scope)) declared.set(scope, new Map());
        if (!declared.get(scope)!.has(node.text)) declared.get(scope)!.set(node.text, node);
      }
    }
    node.forEachChild(collect);
  };
  collect(sourceFile);

  const bindingOf = memo((name: ts.Identifier) => {
    let found: ts.Identifier | undefined;
    for (let scope: ts.Node | undefined = name; scope && !found; scope = scope.parent) {
      found = declared.get(scope)?.get(name.text);
    }
    return found;
  });
  const boundAs = (name: ts.Identifier): string =>
    ts.SyntaxKind[bindingOf(name)?.parent.kind ?? -1] ?? "";
  const bound = new Map<ts.Identifier | undefined, ts.Identifier[]>();
  for (const name of names) if (!isMemberName(name)) group(bound, bindingOf(name), name);
  type Key = ts.Identifier | string;
  const ids = new Map<ts.Node, number>();
  const memberKey = (name: string, owner: ts.Node | undefined): string => {
    if (owner && !ids.has(owner)) ids.set(owner, ids.size);
    return owner ? `.${name}@${ids.get(owner)}` : `.${name}`;
  };
  const classOf = (name: ts.Node | undefined): ClassNode | undefined => {
    const node = name && ts.isIdentifier(name) ? bindingOf(name)?.parent : name;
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
  const ownerOf = (receiver: ts.Node): ts.Node | undefined => {
    let node: ts.Node = unwrapped(receiver as ts.Expression);
    if (ts.isNewExpression(node)) return ownerOfClass(classOf(node.expression));
    if (node.kind === ts.SyntaxKind.ThisKeyword || node.kind === ts.SyntaxKind.SuperKeyword) {
      while (!ts.isSourceFile(node) && !isClassNode(node.parent)) {
        node = node.parent;
        const isOwn = ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node);
        if (isOwn || ts.isObjectLiteralExpression(node)) return undefined;
      }
      return ts.isSourceFile(node) ? undefined : ownerOfClass(node.parent as ClassNode);
    }
    const binding = ts.isIdentifier(node) ? bindingOf(node) : undefined;
    if (!binding) return undefined;
    if (owners.has(binding)) return owners.get(binding);
    owners.set(binding, undefined);
    const { initializer } = binding.parent as Partial<ts.VariableDeclaration>;
    const uses = (bound.get(binding) ?? []).filter((name) => name !== binding);
    const { VariableDeclaration, SpreadAssignment } = ts.SyntaxKind;
    const isVariable = binding.parent.kind === VariableDeclaration;
    let owner = classOf(binding) && ownerOfClass(classOf(binding));
    if (!owner && isVariable && initializer && !uses.some(writtenFrom)) {
      const value = unwrapped(initializer);
      const isHeld = uses.every((use) => isAccess(use.parent) && use.parent.expression === use);
      if (!ts.isObjectLiteralExpression(value)) owner = ownerOf(value);
      else if (isHeld && !value.properties.some((p) => p.kind === SpreadAssignment)) owner = value;
    }
    owners.set(binding, owner);
    return owner;
  };
  const declaredKey = (name: ts.Identifier): string => {
    const { parent } = name.parent;
    if (name.parent.kind === ts.SyntaxKind.Parameter)
      return memberKey(name.text, ownerOfClass(parent.parent as ClassNode));
    if (isClassNode(parent)) return memberKey(name.text, ownerOfClass(parent));
    if (!ts.isObjectLiteralExpression(parent)) return `.${name.text}`;
    if (ts.isCallExpression(parent.parent) && mutatedArgument(parent.parent)) {
      const [target, key] = parent.parent.arguments;
      if (key && ts.isStringLiteralLikeNode(key)) return memberKey(key.text, ownerOf(target));
    }
    const { parent: holder } = wrapping(parent);
    const binding = (holder as Partial<ts.VariableDeclaration>).name;
    const isOwned = binding && ts.isIdentifier(binding) && ownerOf(binding) === parent;
    return memberKey(name.text, isOwned ? parent : undefined);
  };
  const isShared = (name: ts.Identifier): boolean => {
    const { parent } = name;
    if (parent.kind === ts.SyntaxKind.Parameter)
      return ((parent as ts.ParameterDeclaration).modifiers?.length ?? 0) > 0;
    return ts.isModuleBlock(scopeOf(name));
  };
  const keyOf: (node: ts.Node | undefined) => Key | undefined = memo((node) => {
    if (!node) return undefined;
    if (isAccess(node)) {
      const { argumentExpression: at } = node as ts.ElementAccessExpression;
      if (at?.kind === ts.SyntaxKind.NumericLiteral) return undefined;
      return memberKey(accessName(node) ?? "", ownerOf(node.expression));
    }
    if (isListing(node)) return memberKey("", ownerOf(node.arguments[0]));
    if (ts.isStringLiteralLikeNode(node)) return declaredKey(node as unknown as ts.Identifier);
    const name = node as ts.Identifier;
    if (node.kind !== ts.SyntaxKind.PrivateIdentifier && !ts.isIdentifier(node)) return undefined;
    if (isAccess(node.parent) && node.parent.expression !== node && isMemberName(node))
      return keyOf(node.parent);
    if (isMemberName(node)) return declaredKey(name);
    const binding = bindingOf(name);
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
        (other === name || other === "." || name === ".") && (owner === id || !owner || !id),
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
  const functionsOf = (callee: ts.Node): FunctionNode[] => {
    const direct = unwrapped(callee as ts.Expression);
    if (isClassNode(direct)) return constructorsOf(direct);
    if (isFunction(direct)) return [direct];
    return usesOf(keyOf(direct)).flatMap((name) => {
      const { parent } = name;
      if ((parent as Partial<ts.NamedMemberBase>).name !== name || isAccess(parent)) return [];
      if (isFunction(parent)) return [parent];
      const { initializer } = parent as Partial<ts.PropertyDeclaration>;
      const value = initializer ? unwrapped(initializer) : parent;
      return isFunction(value) ? [value] : isClassNode(value) ? constructorsOf(value) : [];
    });
  };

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
        if (isAccess(parent) && parent.expression !== use) return callsOf(parent, seen);
        const heir = parent.parent?.parent;
        if (ts.isExpressionWithTypeArguments(parent) && isClassNode(heir)) {
          const [constructor] = constructorsOf(heir);
          if (constructor?.parent !== heir) return callsOf(heir, seen);
          const { SuperKeyword } = ts.SyntaxKind;
          const calls = nodesIn(constructor).filter(isCalled);
          return calls.flatMap((c) => (calleeOf(c).kind === SuperKeyword ? { call: c } : []));
        }
        return (parent as Partial<ts.NamedMemberBase>).name === use ? [] : callsOf(use, seen);
      });
    };
    const own =
      fn.kind === ts.SyntaxKind.Constructor
        ? callsOf(fn.parent, seen)
        : isFunction(fn) || isClassNode(fn)
          ? named(fn.name)
          : [];
    const node = wrapping(fn);
    const { parent } = node;
    if (isTagged(parent)) return [...own, { call: parent }];
    if (isCalled(parent)) {
      const at = argumentsOf(parent).indexOf(node);
      const params = functionsOf(calleeOf(parent)).map(({ parameters }) => parameters[at]);
      if (at !== -1 && params.length > 0) return [...own, ...params.flatMap((p) => named(p?.name))];
      const callback = calleeOf(parent) === node ? undefined : node;
      return [...own, { call: parent, callback }];
    }
    if (isAccess(parent) && ["call", "apply", "bind"].includes(accessName(parent) ?? "")) {
      const outer = wrapping(parent).parent;
      return isCalled(outer) ? [...own, { call: outer, callback: parent }] : own;
    }
    if (ts.isBinaryExpression(parent) && parent.right === node) {
      return [...own, ...usesOf(keyOf(parent.left)).flatMap((use) => callsOf(useNode(use), seen))];
    }
    const { name, initializer } = parent as Partial<ts.PropertyDeclaration>;
    return initializer === node ? [...own, ...named(name)] : own;
  };

  const referencesTo = memo((fn: ts.Node) => callsOf(fn));
  const isClass = (name: ts.Identifier): boolean =>
    /^ClassD/.test(boundAs(name)) ||
    (/^(Import|NamespaceI|$)/.test(boundAs(name)) && /^[A-Z]/.test(name.text));

  const classed = new Set<ts.Node>();
  const reaching = (value: ts.Node, deep = false, seen: Seen = new Map()): Reached => {
    const nodes = new Set<ts.Node>();
    const classes: { node: ts.Node; instance: boolean }[] = [];
    const isSeen = (item: unknown, deep: boolean, step: string): boolean =>
      !(mark(seen, item, step) || (deep && mark(seen, item, `${step} deep`)));
    const visitAll = (values: readonly (ts.Node | undefined)[], deep: boolean): void => {
      for (const node of values) if (node) visit(node, deep);
    };
    const visitArguments = (param: ts.ParameterDeclaration, deep: boolean): void => {
      const fn = param.parent as FunctionNode;
      const own = fn.parameters.filter((p) => p.name.getText() !== "this");
      const at = own.indexOf(param);
      if (fn.kind === ts.SyntaxKind.SetAccessor) {
        for (const use of usesOf(keyOf(fn.name)))
          visitAll([writtenFrom(useNode(use))?.value], deep);
      }
      for (const { call, callback } of referencesTo(fn)) {
        const args = argumentsOf(call);
        const spread = args.findIndex((arg) => arg.kind === ts.SyntaxKind.SpreadElement);
        if (callback) {
          const callee = unwrapped(calleeOf(call));
          const others = args.filter((arg) => arg !== callback);
          visitAll(isAccess(callee) ? [callee.expression, ...others] : others, true);
        } else if (fn.kind === ts.SyntaxKind.Constructor) visitAll(args, true);
        else if (param.dotDotDotToken) visitAll(args.slice(at), true);
        else if (spread !== -1 && spread <= at) visitAll(args.slice(spread), true);
        else visitAll([args[at]], deep);
      }
    };
    const visitDeclared = (name: ts.Node, deep: boolean): void => {
      let node = name.parent;
      const { propertyName, parent: pattern } = node as ts.BindingElement;
      if (/^ObjectB/.test(ts.SyntaxKind[pattern?.kind])) {
        const { initializer: source } = pattern.parent as ts.VariableDeclaration;
        const taken = ((propertyName ?? name) as ts.Identifier).text;
        follow(memberKey(taken, source && ownerOf(source)), deep);
      }
      for (; isPattern(node); node = node.parent) {
        visitAll([(node as Partial<ts.BindingElement>).initializer], deep);
      }
      const { initializer, type, members, constraint } = node as Partial<
        ts.PropertyDeclaration & ts.InterfaceDeclaration & ts.TypeParameterDeclaration
      >;
      if (isFunction(node)) return visitAll(returnsOf(node), deep);
      if (isClassNode(node)) return;
      visitAll([initializer, type, constraint, ...((members ?? []) as readonly ts.Node[])], deep);
      if (node.kind === ts.SyntaxKind.Parameter)
        visitArguments(node as ts.ParameterDeclaration, deep);
      if (node.parent.kind === ts.SyntaxKind.CatchClause) visit(node.parent.parent, true);
      const loop = node.parent.parent as ts.ForOfStatement;
      if (loop?.kind === ts.SyntaxKind.ForOfStatement && loop.initializer === node.parent) {
        visit(loop.expression, true);
      }
    };
    const visitWrites = (use: ts.Node, deep: boolean): void => {
      if (isSeen(use, deep, "write")) return;
      const written = writtenFrom(use);
      if (written) visit(written.value, deep || written.nested);
      const { name: taken } = use.parent as Partial<ts.PropertyAssignment>;
      if (written?.nested && taken) follow(`.${(taken as ts.Identifier).text}`, deep);
      if (!deep) return;
      let node = use;
      for (; ; node = node.parent) {
        const { parent } = node;
        if (isWrapped(parent)) continue;
        if (isAccess(parent) && parent.expression === node) continue;
        if (!isCalled(parent)) break;
        const args = argumentsOf(parent);
        if (calleeOf(parent) === node) {
          if (node === use) return;
          visitAll(args, true);
          continue;
        }
        const functions = node === use ? functionsOf(calleeOf(parent)) : [];
        for (const { parameters } of functions) {
          const param = parameters[args.indexOf(node)];
          for (const name of param ? usesOf(keyOf(param.name)) : []) {
            if (!isBinding(name)) visitWrites(name, true);
          }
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
      const { ThisKeyword, ConditionalExpression, AwaitExpression, HeritageClause } = ts.SyntaxKind;
      if (node.kind === HeritageClause) return;
      if (node.kind === ThisKeyword) classes.push({ node, instance: false });
      if (ts.isIdentifier(node)) {
        if (/^(Import|NamespaceI|Class|$)/.test(boundAs(node)))
          classes.push({ node, instance: isInstanceType(node) });
        if (!isClass(node)) follow(keyOf(node)!, deep);
        return;
      }
      if (isAccess(node)) {
        if (ts.isPropertyAccessExpression(node)) classes.push({ node, instance: false });
        if (accessName(node) === "constructor" && !classed.has(node)) {
          classed.add(node);
          const { classes: held } = reaching(node.expression);
          classes.push(...held.map((reached) => ({ ...reached, instance: false })));
          classed.delete(node);
        }
        visit(node.expression, true);
        const key = keyOf(node);
        if (key) follow(key, deep);
        else visit((node as ts.ElementAccessExpression).argumentExpression, true);
        return;
      }
      if (isCalled(node)) {
        const functions = ts.isCallExpression(node) ? functionsOf(node.expression) : [];
        if (functions.length > 0) return visitAll(functions.flatMap(returnsOf), deep);
        if (isListing(node)) follow(keyOf(node)!, deep);
      }
      if (node.kind === ConditionalExpression) {
        const { whenTrue, whenFalse } = node as ts.ConditionalExpression;
        return visitAll([whenTrue, whenFalse], deep);
      }
      const isSame =
        isWrapped(node) || ts.isBinaryExpression(node) || node.kind === AwaitExpression;
      const isType = /Type$/.test(ts.SyntaxKind[node.kind]);
      node.forEachChild((child) => {
        if ((node as Partial<ts.PropertyAssignment>).name !== child)
          visit(child, deep || !(isSame || isType));
      });
    };
    if (value.kind === ts.SyntaxKind.BindingElement) {
      visitDeclared((value as ts.BindingElement).name!, false);
    } else if (ts.isObjectLiteralExpression(value.parent)) {
      visitAll([writtenFrom(value.parent)?.value], false);
    } else visit(value, deep);
    return { nodes, classes };
  };

  const isChangedLater = (list: ts.Node, holder?: ts.Node): boolean => {
    let changed = false;
    const seen: Seen = new Map();
    const pending: [ts.Node, Kind][] = [];
    const holdKey = (key: Key | undefined, kind: Kind): void => {
      if (key === undefined || !mark(seen, key, `key ${kind}`)) return;
      for (const name of usesOf(key)) {
        const { parent } = name;
        const element = parent as ts.BindingElement;
        const isTaken = element.propertyName === name || keyOf(name) !== key;
        const { name: member, initializer: into = member } = parent as ts.PropertyAssignment;
        if (member === name && into && writtenFrom(into)) hold(into, kind);
        if (parent.kind === ts.SyntaxKind.BindingElement && isTaken) {
          hold(element.name!, kind);
        } else if (parent.kind === ts.SyntaxKind.SetAccessor) {
          hold((parent as ts.SetAccessorDeclaration).parameters[0].name, kind);
        } else if (isAccess(parent) || !((element as Partial<ts.BindingElement>).name === name)) {
          if (!isMemberName(name) || isAccess(parent))
            pending.push([useNode(name), isListing(name) ? "box" : kind]);
        } else if (parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment) {
          if (keyOf(name) === key) pending.push([name, kind]);
        }
      }
    };
    const hold = (target: ts.Node, kind: Kind): void => {
      const node = unwrapped(target as ts.Expression);
      const key = keyOf(node);
      if (key !== undefined) return holdKey(key, kind);
      if (isAccess(node)) return hold(node.expression, "box");
      if (kind === "list") return;
      node.forEachChild((child) => {
        if (/^(BindingE|VariableD|ShorthandP)/.test(ts.SyntaxKind[child.kind]))
          hold((child as ts.BindingElement).name!, "any");
        else if (ts.isPropertyAssignment(child)) hold(child.initializer, "any");
        else if (ts.isArrayLiteralExpression(node)) hold(child, "any");
      });
    };
    const holdCallbacks = (args: readonly ts.Node[]): void => {
      for (const { parameters } of args.flatMap(functionsOf)) {
        for (const param of parameters) hold(param.name, "any");
      }
    };
    const pass = (call: Called, arg: ts.Node, kind: Kind): void => {
      if (kind !== "box" && mutatedArgument(call) === arg) return void (changed = true);
      const args = argumentsOf(call);
      const functions = functionsOf(calleeOf(call));
      for (const { parameters } of functions) {
        const own = parameters.filter((p) => p.name.getText() !== "this");
        const at = args.indexOf(arg);
        const isSpread = arg.kind === ts.SyntaxKind.SpreadElement;
        for (const param of isSpread ? own.slice(at) : [own[at] ?? own.at(-1)]) {
          if (param?.dotDotDotToken) hold(param.name, "box");
          else if (param && (isSpread || own[at])) hold(param.name, kind);
        }
      }
      if (functions.length > 0) return;
      const callee = unwrapped(calleeOf(call));
      if (COMPUTES.test(callee.getText())) return;
      const copies = COPIES.test(callee.getText());
      if (copies && kind === "list") return;
      holdCallbacks(args.filter((other) => other !== arg));
      if (copies) return void pending.push([call, "box"]);
      if (isAccess(callee) && !isCalled(unwrapped(callee.expression)))
        hold(callee.expression, "box");
      pending.push([call, "any"]);
    };
    const returned = (fn: FunctionNode, kind: Kind): void => {
      if (fn.kind === ts.SyntaxKind.GetAccessor) holdKey(keyOf(fn.name), kind);
      for (const { call, callback } of callsOf(fn)) pending.push([call, callback ? "any" : kind]);
    };
    const flow = (node: ts.Node, kind: Kind): void => {
      const { parent } = node;
      if (isWrapped(parent)) return void pending.push([parent, kind]);
      if (isAccess(parent)) {
        if (parent.expression !== node) return;
        const outer = wrapping(parent).parent;
        const called = isCalled(outer) && unwrapped(calleeOf(outer)) === parent ? outer : undefined;
        const isComputed =
          kind === "list" && called !== undefined && accessName(parent) === undefined;
        const isWritten = isElement(parent) && writtenFrom(parent) !== undefined;
        if (kind !== "box" && (isMutation(parent) || isComputed || isWritten)) {
          changed = true;
        } else if (kind !== "list") {
          if (called) holdCallbacks(argumentsOf(called));
          pending.push([called ?? parent, "any"]);
        }
        return;
      }
      if (isCalled(parent)) return pass(parent, node, kind);
      if (ts.isArrowFunction(parent) && parent.body === node) return returned(parent, kind);
      if (ts.isBinaryExpression(parent)) {
        const operator = parent.operatorToken.getText();
        if (ASSIGNMENT.test(operator)) {
          if (parent.left === node) return;
          hold(parent.left, kind);
        } else if (!/^(\|\||\?\?|&&|,)$/.test(operator)) return;
        return void pending.push([parent, kind]);
      }
      const { initializer, name } = parent as Partial<ts.PropertyDeclaration>;
      switch (parent.kind) {
        case ts.SyntaxKind.TemplateSpan: {
          const tagged = parent.parent.parent;
          return isTagged(tagged) ? pass(tagged, node, kind) : undefined;
        }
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
          holdKey(declaredKey(name as ts.Identifier), kind);
          return void pending.push([parent.parent, "box"]);
        case ts.SyntaxKind.ArrayLiteralExpression:
          return void pending.push([parent, "box"]);
        case ts.SyntaxKind.SpreadElement:
        case ts.SyntaxKind.SpreadAssignment:
          return kind === "list" ? undefined : void pending.push([parent, "any"]);
        case ts.SyntaxKind.ObjectLiteralExpression:
        case ts.SyntaxKind.AwaitExpression:
          return void pending.push([parent, kind]);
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
      if (mark(seen, ...next)) flow(...next);
    }
    return changed;
  };

  return {
    uses: (name: ts.Identifier) => usesOf(keyOf(name)),
    isVariable: (root: ts.Identifier) => !/^(Import|NamespaceI|ClassD|$)/.test(boundAs(root)),
    reaching,
    isChangedLater,
  };
});
