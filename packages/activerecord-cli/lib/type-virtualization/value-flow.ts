import * as ts from "./ts-ast.js";

type Access = ts.PropertyAccessExpression | ts.ElementAccessExpression;
type FunctionNode = ts.Node & {
  name?: ts.Node;
  type?: ts.TypeNode;
  parameters: readonly ts.ParameterDeclaration[];
  body?: ts.Node;
};
type Called = ts.CallExpression | ts.NewExpression;
type Kind = "list" | "box" | "any";

/** @noRailsEquivalent PERMANENT */
export interface Reached {
  nodes: ReadonlySet<ts.Node>;
  classes: readonly { node: ts.Node; instance: boolean }[];
}

/** @noRailsEquivalent PERMANENT */
export interface ValueFlow {
  uses(name: ts.Identifier): readonly ts.Identifier[];
  isVariable(root: ts.Identifier): boolean;
  reaching(value: ts.Node, deep?: boolean): Reached;
  isChangedLater(list: ts.Node, holder?: ts.Node): boolean;
}

export function isAccess(node: ts.Node): node is Access {
  return ts.isPropertyAccessExpression(node) || node.kind === ts.SyntaxKind.ElementAccessExpression;
}

export function accessName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  const key = (node as Partial<ts.ElementAccessExpression>).argumentExpression;
  return key && ts.isStringLiteralLikeNode(key) ? key.text : undefined;
}

export function isWrapped(
  node: ts.Node,
): node is
  ts.ParenthesizedExpression | ts.AsExpression | ts.SatisfiesExpression | ts.NonNullExpression {
  return (
    node.kind === ts.SyntaxKind.ParenthesizedExpression ||
    node.kind === ts.SyntaxKind.AsExpression ||
    node.kind === ts.SyntaxKind.SatisfiesExpression ||
    node.kind === ts.SyntaxKind.NonNullExpression
  );
}

export function unwrapped(node: ts.Expression): ts.Expression {
  while (isWrapped(node)) node = node.expression;
  return node;
}

export function wrapping(node: ts.Node): ts.Node {
  while (isWrapped(node.parent)) node = node.parent;
  return node;
}

function isMemberName(node: ts.Node): boolean {
  const { parent } = node;
  const { name, propertyName, right } = parent as Partial<ts.BindingElement & ts.QualifiedName>;
  if (parent.kind === ts.SyntaxKind.BindingElement) return propertyName === node;
  if (parent.kind === ts.SyntaxKind.QualifiedName) return right === node;
  return name === node && /^(Prop|Method|[GS]etA|EnumM)/.test(ts.SyntaxKind[parent.kind]);
}

export function isBinding(node: ts.Identifier): boolean {
  const { kind } = node.parent;
  return (
    (node.parent as Partial<ts.BindingElement>).name === node &&
    !isMemberName(node) &&
    kind !== ts.SyntaxKind.ShorthandPropertyAssignment &&
    kind !== ts.SyntaxKind.ExportSpecifier
  );
}

export const ASSIGNMENT = /^[^=!<>]*=$/;

function isPattern({ kind }: ts.Node): boolean {
  const { BindingElement, ObjectBindingPattern, ArrayBindingPattern } = ts.SyntaxKind;
  return kind === BindingElement || kind === ObjectBindingPattern || kind === ArrayBindingPattern;
}

function isFunction(node: ts.Node): node is FunctionNode {
  return (node as Partial<FunctionNode>).parameters !== undefined;
}

function isCalled(node: ts.Node): node is Called {
  return ts.isCallExpression(node) || ts.isNewExpression(node);
}

function argumentsOf(call: Called): readonly ts.Node[] {
  return call.arguments ?? [];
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
    if (node.kind === ts.SyntaxKind.ReturnStatement && expression) values.push(expression);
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
  let type = node.parent.parent;
  while (/^(Union|Intersection|Array|Tuple|Parenthesized)Type$/.test(ts.SyntaxKind[type.kind])) {
    type = type.parent;
  }
  const container = ts.isTypeReferenceNode(type) ? type.typeName.getText() : undefined;
  if (kind === TypeQuery) return container === "InstanceType";
  if (type.kind === ConstructorType || type.kind === ConstructSignature) return false;
  return container === undefined || INSTANCE_CONTAINERS.test(container);
}

const COMPUTES = /^(JSON\.stringify|String|Boolean|Number|Array\.isArray|structuredClone)$/;
const COPIES = /^(Array\.from|Set|Map)$/;

/** @noRailsEquivalent PERMANENT */
export function isCopied(call: Called): boolean {
  const callee = call.expression.getText();
  return COMPUTES.test(callee) || COPIES.test(callee);
}

const flows = new WeakMap<ts.SourceFile, ValueFlow>();

/** @noRailsEquivalent PERMANENT */
export function valueFlow(
  sourceFile: ts.SourceFile,
  isMutation: (node: ts.Node) => boolean,
): ValueFlow {
  const cached = flows.get(sourceFile);
  if (cached) return cached;

  const names: ts.Identifier[] = [];
  const declared = new Map<ts.Node, Map<string, ts.Identifier>>();
  const collect = (node: ts.Node): void => {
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

  const bindings = new Map<ts.Identifier, ts.Identifier | undefined>();
  const bindingOf = (name: ts.Identifier): ts.Identifier | undefined => {
    if (bindings.has(name)) return bindings.get(name);
    let found: ts.Identifier | undefined;
    for (let scope: ts.Node | undefined = name; scope && !found; scope = scope.parent) {
      found = declared.get(scope)?.get(name.text);
    }
    bindings.set(name, found);
    return found;
  };
  type Key = ts.Identifier | string;
  const keyOf = (node: ts.Node | undefined): Key | undefined => {
    if (!node) return undefined;
    if (isAccess(node)) {
      const name = accessName(node);
      return name === undefined ? undefined : `.${name}`;
    }
    if (ts.isStringLiteralLikeNode(node)) return `.${node.text}`;
    if (!ts.isIdentifier(node)) return undefined;
    return isMemberName(node) ? `.${node.text}` : (bindingOf(node) ?? node.text);
  };
  const byKey = new Map<Key, ts.Identifier[]>();
  const index = (key: Key, name: ts.Identifier): void => {
    if (byKey.has(key)) byKey.get(key)!.push(name);
    else byKey.set(key, [name]);
  };
  for (const name of names) {
    index(keyOf(name)!, name);
    const { kind } = name.parent;
    const { propertyName } = name.parent as Partial<ts.BindingElement>;
    const isMember =
      kind === ts.SyntaxKind.ShorthandPropertyAssignment ||
      (kind === ts.SyntaxKind.BindingElement && !propertyName && isBinding(name));
    if (isMember) index(`.${name.text}`, name);
  }
  const usesOf = (key: Key | undefined): readonly ts.Identifier[] => byKey.get(key ?? "") ?? [];
  const useNode = (name: ts.Identifier): ts.Node =>
    isMemberName(name) && isAccess(name.parent) ? name.parent : name;

  const functionsOf = (callee: ts.Node): FunctionNode[] => {
    const direct = unwrapped(callee as ts.Expression);
    if (isFunction(direct)) return [direct];
    return usesOf(keyOf(direct)).flatMap((name) => {
      const { parent } = name;
      if ((parent as Partial<ts.NamedMemberBase>).name !== name || isAccess(parent)) return [];
      if (isFunction(parent)) return [parent];
      const { members, initializer } = parent as Partial<
        ts.ClassDeclaration & ts.PropertyDeclaration
      >;
      const value = initializer && unwrapped(initializer);
      if (value && isFunction(value)) return [value];
      const { Constructor } = ts.SyntaxKind;
      return ((members ?? []) as readonly ts.Node[]).filter(
        (member): member is FunctionNode => member.kind === Constructor,
      );
    });
  };

  const callsOf = (
    fn: ts.Node,
    seen = new Set<unknown>(),
  ): { call: Called; callback?: ts.Node }[] => {
    if (seen.has(fn)) return [];
    seen.add(fn);
    const named = (name: ts.Node | undefined): { call: Called; callback?: ts.Node }[] => {
      const key = keyOf(name);
      if (seen.has(key)) return [];
      seen.add(key);
      return usesOf(key).flatMap((use) => {
        const { parent } = use;
        if (parent.kind === ts.SyntaxKind.BindingElement)
          return named((parent as ts.BindingElement).name);
        if (isAccess(parent) && parent.expression !== use) return callsOf(parent, seen);
        return (parent as Partial<ts.NamedMemberBase>).name === use ? [] : callsOf(use, seen);
      });
    };
    const own =
      fn.kind === ts.SyntaxKind.Constructor
        ? named((fn.parent as ts.ClassDeclaration).name)
        : isFunction(fn)
          ? named(fn.name)
          : [];
    const node = wrapping(fn);
    const { parent } = node;
    if (isCalled(parent)) {
      const at = argumentsOf(parent).indexOf(node);
      const params = functionsOf(parent.expression).map(({ parameters }) => parameters[at]);
      if (at !== -1 && params.length > 0) return [...own, ...params.flatMap((p) => named(p?.name))];
      return [
        ...own,
        parent.expression === node ? { call: parent } : { call: parent, callback: node },
      ];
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

  const isClass = (name: ts.Identifier): boolean => {
    const binding = bindingOf(name);
    if (binding && ts.isClassDeclaration(binding.parent)) return true;
    const isImport = binding && /^(Import|NamespaceI)/.test(ts.SyntaxKind[binding.parent.kind]);
    return (!binding || isImport === true) && /^[A-Z]/.test(name.text);
  };

  const reaching = (value: ts.Node, deep = false): Reached => {
    const nodes = new Set<ts.Node>();
    const classes: { node: ts.Node; instance: boolean }[] = [];
    const deeply = new Set<unknown>();
    const isSeen = (item: unknown, deep: boolean, seen: Set<unknown>): boolean => {
      if (deeply.has(item) || (!deep && seen.has(item))) return true;
      (deep ? deeply : seen).add(item);
      return false;
    };
    const followed = new Set<unknown>();
    const visitAll = (values: readonly (ts.Node | undefined)[], deep: boolean): void => {
      for (const node of values) if (node) visit(node, deep);
    };
    const visitArguments = (param: ts.ParameterDeclaration, deep: boolean): void => {
      const fn = param.parent as FunctionNode;
      const own = fn.parameters.filter((p) => p.name.getText() !== "this");
      const at = own.indexOf(param);
      for (const { call, callback } of callsOf(fn)) {
        const args = argumentsOf(call);
        const spread = args.findIndex((arg) => arg.kind === ts.SyntaxKind.SpreadElement);
        if (callback) {
          const callee = unwrapped(call.expression);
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
      for (; isPattern(node); node = node.parent) {
        visitAll([(node as Partial<ts.BindingElement>).initializer], deep);
      }
      const { initializer, type, members, constraint } = node as Partial<
        ts.PropertyDeclaration & ts.InterfaceDeclaration & ts.TypeParameterDeclaration
      >;
      if (isFunction(node)) return visitAll(returnsOf(node), deep);
      if (ts.isClassDeclaration(node) || node.kind === ts.SyntaxKind.ClassExpression) return;
      visitAll([initializer, type, constraint, ...((members ?? []) as readonly ts.Node[])], deep);
      if (node.kind === ts.SyntaxKind.Parameter)
        visitArguments(node as ts.ParameterDeclaration, deep);
      const loop = node.parent.parent as ts.ForOfStatement;
      if (loop?.kind === ts.SyntaxKind.ForOfStatement && loop.initializer === node.parent) {
        visit(loop.expression, true);
      }
    };
    const visitWrites = (use: ts.Node, deep: boolean): void => {
      const written = writtenFrom(use);
      if (written) visit(written.value, deep || written.nested);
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
      if (isSeen(key, deep, followed)) return;
      for (const name of usesOf(key)) {
        const { parent } = name;
        const isShorthand = parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment;
        if (typeof key === "string" && isShorthand && key.startsWith(".")) visit(name, deep);
        else if ((parent as Partial<ts.NamedMemberBase>).name === name && !isAccess(parent)) {
          if (!isShorthand && (isBinding(name) || isMemberName(name))) visitDeclared(name, deep);
          if (isShorthand) visitWrites(name, deep);
        } else if (!isMemberName(name) || isAccess(parent)) visitWrites(useNode(name), deep);
      }
    };
    const visited = new Set<unknown>();
    const visit = (node: ts.Node, deep: boolean): void => {
      if (isSeen(node, deep, visited)) return;
      nodes.add(node);
      if (isFunction(node)) return visitAll(returnsOf(node), true);
      const { ThisKeyword, ConditionalExpression, AwaitExpression, HeritageClause } = ts.SyntaxKind;
      if (node.kind === HeritageClause) return;
      if (node.kind === ThisKeyword) classes.push({ node, instance: false });
      if (ts.isIdentifier(node)) {
        const instance = isInstanceType(node);
        const binding = bindingOf(node);
        const isLocal =
          binding && !/^(Import|NamespaceI|Class)/.test(ts.SyntaxKind[binding.parent.kind]);
        if (!isLocal) classes.push({ node, instance });
        if (!isClass(node)) follow(keyOf(node)!, deep);
        return;
      }
      if (isAccess(node)) {
        if (ts.isPropertyAccessExpression(node)) classes.push({ node, instance: false });
        visit(node.expression, true);
        const key = keyOf(node);
        if (key) follow(key, deep);
        else visit((node as ts.ElementAccessExpression).argumentExpression, true);
        return;
      }
      if (isCalled(node)) {
        const functions = ts.isCallExpression(node) ? functionsOf(node.expression) : [];
        if (functions.length > 0) return visitAll(functions.flatMap(returnsOf), deep);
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
    const seen = new Set<string>();
    const ids = new Map<Key, number>();
    const pending: [ts.Node, Kind][] = [];
    const holdKey = (key: Key | undefined, kind: Kind): void => {
      if (key === undefined) return;
      if (!ids.has(key)) ids.set(key, ids.size);
      const id = `${ids.get(key)}/${kind}`;
      if (seen.has(id)) return;
      seen.add(id);
      for (const name of usesOf(key)) {
        const { parent } = name;
        const element = parent as ts.BindingElement;
        if (parent.kind === ts.SyntaxKind.BindingElement && typeof key === "string") {
          hold(element.name!, kind);
        } else if (isAccess(parent) || !((element as Partial<ts.BindingElement>).name === name)) {
          if (!isMemberName(name) || isAccess(parent)) pending.push([useNode(name), kind]);
        } else if (parent.kind === ts.SyntaxKind.ShorthandPropertyAssignment) {
          if (typeof key !== "string") pending.push([name, kind]);
        }
      }
    };
    const hold = (target: ts.Node, kind: Kind): void => {
      const node = unwrapped(target as ts.Expression);
      if (ts.isIdentifier(node)) return holdKey(bindingOf(node) ?? node.text, kind);
      if (isAccess(node)) {
        const key = keyOf(node);
        return key ? holdKey(key, kind) : hold(node.expression, "box");
      }
      if (kind === "list") return;
      const { BindingElement, VariableDeclaration, PropertyAssignment } = ts.SyntaxKind;
      node.forEachChild((child) => {
        if (child.kind === BindingElement || child.kind === VariableDeclaration)
          hold((child as ts.BindingElement).name!, "any");
        else if (child.kind === PropertyAssignment)
          hold((child as ts.PropertyAssignment).initializer, "any");
        else if (child.kind === ts.SyntaxKind.ShorthandPropertyAssignment)
          hold((child as ts.ShorthandPropertyAssignment).name, "any");
        else if (ts.isArrayLiteralExpression(node)) hold(child, "any");
      });
    };
    const holdCallbacks = (args: readonly ts.Node[]): void => {
      for (const { parameters } of args.flatMap(functionsOf)) {
        for (const param of parameters) hold(param.name, "any");
      }
    };
    const pass = (call: Called, arg: ts.Node, kind: Kind): void => {
      const args = argumentsOf(call);
      const functions = functionsOf(call.expression);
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
      const callee = unwrapped(call.expression);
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
        const called =
          isCalled(outer) && unwrapped(outer.expression) === parent ? outer : undefined;
        const isIndexed = !ts.isPropertyAccessExpression(parent);
        const isComputed =
          kind === "list" && called !== undefined && accessName(parent) === undefined;
        const isWritten = isIndexed && writtenFrom(parent) !== undefined;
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
        case ts.SyntaxKind.ReturnStatement: {
          let fn: ts.Node = parent;
          while (!isFunction(fn) && !ts.isSourceFile(fn)) fn = fn.parent;
          return isFunction(fn) ? returned(fn, kind) : undefined;
        }
        case ts.SyntaxKind.VariableDeclaration:
        case ts.SyntaxKind.Parameter:
        case ts.SyntaxKind.BindingElement:
          return initializer === node ? hold(name!, kind) : undefined;
        case ts.SyntaxKind.PropertyDeclaration:
          return initializer === node ? holdKey(keyOf(name), kind) : undefined;
        case ts.SyntaxKind.PropertyAssignment:
        case ts.SyntaxKind.ShorthandPropertyAssignment:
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
    const visited = new Map<ts.Node, Set<Kind>>();
    for (let next = pending.pop(); next && !changed; next = pending.pop()) {
      const [node, kind] = next;
      if (visited.get(node)?.has(kind)) continue;
      visited.set(node, (visited.get(node) ?? new Set<Kind>()).add(kind));
      flow(node, kind);
    }
    return changed;
  };

  const flowed: ValueFlow = {
    uses: (name) => usesOf(keyOf(name)),
    isVariable: (root) => {
      const binding = bindingOf(root);
      return (
        binding !== undefined &&
        !/^(Import|NamespaceI|ClassD)/.test(ts.SyntaxKind[binding.parent.kind])
      );
    },
    reaching,
    isChangedLater,
  };
  flows.set(sourceFile, flowed);
  return flowed;
}
