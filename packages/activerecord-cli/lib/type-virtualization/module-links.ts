import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import {
  isAccess,
  isBinding,
  isMemberName,
  isWritten,
  lastName,
  namesIn,
  nodesIn,
  staticClass,
  unwrapped,
  wrapping,
} from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export interface Linked {
  sourceFile: ts.SourceFile;
  name: string;
}

/** @noRailsEquivalent PERMANENT */
export interface Link {
  (name: ts.Identifier): Linked | undefined;
  sources: readonly { fileName: string; text: string; sourceFile: ts.SourceFile }[];
  declares(source: ts.Expression, name: string, target: ts.Expression): boolean;
}

type Renames = [from: string, to: string][];

/** @noRailsEquivalent PERMANENT */
export const importsOf = bySource((sourceFile) => {
  const imports = new Map<string, readonly [specifier: string, exported?: string]>();
  const declarations = sourceFile.statements.filter(ts.isImportDeclaration);
  for (const { moduleSpecifier, importClause } of declarations) {
    const { name, namedBindings: named } = importClause ?? {};
    const specifier = moduleSpecifier.getText().slice(1, -1);
    if (name) imports.set(name.text, [specifier, "default"]);
    if (named && ts.isNamespaceImport(named)) imports.set(named.name.text, [specifier]);
    for (const el of named && ts.isNamedImports(named) ? named.elements : [])
      imports.set(el.name.text, [specifier, (el.propertyName ?? el.name).text]);
  }
  return imports;
});

/** @noRailsEquivalent PERMANENT */
export function isImported(name: ts.Identifier): boolean {
  if (holderOf(name)) return namespaceOf(name) !== undefined;
  if (isMemberName(name) || bindingOf(name)) return false;
  return importsOf(name.getSourceFile()).get(name.text)?.[1] !== undefined;
}

/** @noRailsEquivalent PERMANENT */
export function holderOf(name: ts.Node): ts.Expression | undefined {
  const { parent } = name;
  const { argumentExpression } = parent as Partial<ts.ElementAccessExpression>;
  if (
    ts.isPropertyAccessExpression(parent)
      ? parent.name === name
      : ts.isStringLiteral(name) && argumentExpression === name
  )
    return unwrapped((parent as ts.PropertyAccessExpression).expression);
  if (parent.kind !== ts.SyntaxKind.BindingElement) return undefined;
  const { propertyName, name: bound } = parent as ts.BindingElement;
  return (propertyName ?? bound) === name ? sourceOf(parent.parent.parent) : undefined;
}

function sourceOf(declaration: ts.Node): ts.Expression | undefined {
  const { type, initializer } = declaration as Partial<ts.VariableDeclaration>;
  const { exprName, isTypeOf } = (type ?? {}) as Partial<ts.TypeQueryNode & ts.ImportTypeNode>;
  if (exprName) return exprName;
  if (isTypeOf) return type as ts.Node as ts.Expression;
  if (declaration.kind === ts.SyntaxKind.BindingElement)
    return elementOf(declaration as ts.BindingElement);
  if (initializer) return unwrapped(initializer);
  if (declaration.kind !== ts.SyntaxKind.Parameter) return undefined;
  const { expression: then } = wrapping(declaration.parent).parent as Partial<ts.CallExpression>;
  const isFirst = (declaration.parent as ts.FunctionExpression).parameters[0] === declaration;
  if (!isFirst || !then || lastName(then) !== "then") return undefined;
  return unwrapped((then as ts.PropertyAccessExpression).expression);
}

function elementOf(element: ts.BindingElement): ts.Expression | undefined {
  const { dotDotDotToken: rest } = element;
  const pattern = element.parent as ts.ArrayBindingPattern;
  let list = sourceOf(pattern.parent);
  if (list?.kind === ts.SyntaxKind.AwaitExpression)
    list = unwrapped((list as ts.AwaitExpression).expression);
  if (list && ts.isCallExpression(list) && list.expression.getText() === "Promise.all")
    list = list.arguments[0] && unwrapped(list.arguments[0]);
  if (rest || !list || !ts.isArrayLiteralExpression(list)) return undefined;
  const taken = list.elements[[...pattern.elements].indexOf(element)];
  return taken && unwrapped(taken);
}

/** @noRailsEquivalent PERMANENT */
export function boundTo(name: ts.Identifier): ts.Expression | undefined {
  const { parent } = name;
  return (parent as Partial<ts.VariableDeclaration>).name === name ? sourceOf(parent) : undefined;
}

/** @noRailsEquivalent PERMANENT */
export function ownerOf(name: ts.Node): ts.Node {
  let owner = name.parent;
  while (/^(Binding|ObjectB|ArrayB)/.test(ts.SyntaxKind[owner.kind])) owner = owner.parent;
  return owner;
}

const assignments = bySource((sourceFile) =>
  nodesIn(sourceFile)
    .filter(ts.isBinaryExpression)
    .filter(({ left }) => isWritten(left))
    .flatMap(({ left, right }) =>
      nodesIn(left)
        .filter(ts.isIdentifier)
        .filter((name) => !isAccess(name.parent))
        .map((name) => ({ name, value: right })),
    ),
);

/** @noRailsEquivalent PERMANENT */
export function assignmentsTo(bound: ts.Identifier): { taken?: string; value: ts.Expression }[] {
  return assignments(bound.getSourceFile())
    .filter(({ name }) => name.text === bound.text && bindingOf(name) === bound)
    .flatMap(({ name, value }) => {
      const { parent } = name;
      const { name: key } = parent as Partial<ts.PropertyAssignment>;
      if (ts.isPropertyAssignment(parent) && key === name) return [];
      const isTaken = /^(Shorthand)?PropertyAssignment$/.test(ts.SyntaxKind[parent.kind]);
      return [{ taken: isTaken ? lastName(key) : undefined, value: unwrapped(value) }];
    });
}

/** @noRailsEquivalent PERMANENT */
export function isLoadedValue(
  source: ts.Node,
  key: string | undefined,
  seen = new Set<ts.Node>(),
): boolean {
  if (source.kind === ts.SyntaxKind.AwaitExpression) return true;
  if (isFunction(source)) return false;
  if (ts.isObjectLiteralExpression(source)) {
    if (source.properties.some((property) => lastName(property) === key)) return false;
  }
  if (ts.isIdentifier(source)) {
    const bound = isMemberName(source) ? undefined : bindingOf(source);
    return bound !== undefined && isLoaded(bound, key, seen);
  }
  let isFound = false;
  source.forEachChild((child) => {
    isFound ||= isLoadedValue(child, key, seen);
  });
  return isFound;
}

function takenKey(name: ts.Identifier): string | undefined {
  const { propertyName = name } = name.parent as Partial<ts.BindingElement>;
  return lastName(propertyName);
}

/** @noRailsEquivalent PERMANENT */
export function isLoaded(
  name: ts.Identifier,
  key = takenKey(name),
  seen = new Set<ts.Node>(),
): boolean {
  if (seen.has(name)) return false;
  seen.add(name);
  const owner = ownerOf(name);
  const { kind, type, initializer, parent } = owner as ts.ParameterDeclaration;
  if (type) {
    const { exprName, isTypeOf } = type as Partial<ts.TypeQueryNode & ts.ImportTypeNode>;
    if (exprName) return isLoadedValue(exprName, key, seen);
    if (isTypeOf || !initializer) return isTypeOf === true;
  }
  const loop = parent.parent as ts.Node | undefined;
  if (loop?.kind === ts.SyntaxKind.ForOfStatement && kind !== ts.SyntaxKind.Parameter) {
    const { expression } = loop as ts.ForOfStatement;
    return /^for await\b/.test(loop.getText()) || isLoadedValue(expression, key, seen);
  }
  if (initializer) return isLoadedValue(initializer, key, seen);
  if (kind === ts.SyntaxKind.Parameter) {
    const { expression: callee } = wrapping(parent).parent as Partial<ts.CallExpression>;
    if (!callee || !ts.isPropertyAccessExpression(callee)) return false;
    const receiver = unwrapped(callee.expression);
    const bound = ts.isIdentifier(receiver) ? bindingOf(receiver) : undefined;
    if (bound) return isLoaded(bound, key, seen);
    const isThen = callee.name.text === "then" && sourceOf(owner) !== undefined;
    return isThen || isLoadedValue(receiver, key, seen);
  }
  return assignmentsTo(name).some(({ value }) => isLoadedValue(value, key, seen));
}

/** @noRailsEquivalent PERMANENT */
export function namespaceOf(name: ts.Node): ts.Identifier | ts.StringLiteral | undefined {
  let holder = holderOf(name);
  for (const seen = new Set<ts.Node>(); holder && ts.isIdentifier(holder);) {
    const bound = bindingOf(holder);
    if (!bound) return importsOf(holder.getSourceFile()).has(holder.text) ? holder : undefined;
    holder = seen.has(bound) ? undefined : boundTo(bound);
    seen.add(bound);
  }
  if (holder?.kind === ts.SyntaxKind.AwaitExpression)
    holder = unwrapped((holder as ts.AwaitExpression).expression);
  const { argument } = (holder ?? {}) as Partial<ts.ImportTypeNode>;
  let specifier: ts.Node | undefined = (argument as Partial<ts.LiteralTypeNode>)?.literal;
  if (holder && ts.isCallExpression(holder)) {
    const isImport = holder.expression.kind === ts.SyntaxKind.ImportKeyword;
    specifier = isImport ? holder.arguments[0] : undefined;
  }
  return specifier && ts.isStringLiteral(specifier) ? specifier : undefined;
}

const bindingsOf = bySource((sourceFile) => {
  const bindings = new Map<string, { name: ts.Identifier; scope: ts.Node }[]>();
  const statements = sourceFile.statements.filter((s) => !ts.isImportDeclaration(s));
  for (const name of namesIn(statements.flatMap(nodesIn)).filter(isBinding)) {
    const named = bindings.get(name.text) ?? [];
    bindings.set(name.text, [...named, { name, scope: scopeOf(name) }]);
  }
  return bindings;
});

/** @noRailsEquivalent PERMANENT */
export function bindingOf(name: ts.Identifier): ts.Identifier | undefined {
  const around = bindingsOf(name.getSourceFile())
    .get(name.text)
    ?.filter(({ scope }) => isWithin(name, scope));
  return around?.sort((a, b) => (isWithin(b.scope, a.scope) ? 1 : -1))[0]?.name;
}

interface Unit {
  root: ts.Node;
  nodes: ts.Node[];
  names: ts.Identifier[];
  declared: { text: string; scope: ts.Node }[];
}

/** @noRailsEquivalent PERMANENT */
export function scopeOf(binding: ts.Node): ts.Node {
  const { parent } = binding;
  const isOwn = isFunction(parent) && parent.name === binding;
  let node = isOwn ? parent.parent : parent;
  const isVar = /^var\b/.test(ownerOf(binding).parent?.getText() ?? "");
  while (!(isVar ? isHoist(node) : isScope(node))) node = node.parent;
  return node;
}

function isScope(node: ts.Node): boolean {
  const isBlock = (node as Partial<ts.Block>).statements !== undefined;
  return isBlock || isFunction(node) || /^For/.test(ts.SyntaxKind[node.kind]);
}

function isHoist(node: ts.Node): boolean {
  const { ClassStaticBlockDeclaration } = ts.SyntaxKind;
  if (ts.isSourceFile(node) || ts.isModuleBlock(node) || isFunction(node)) return true;
  return node.kind === ClassStaticBlockDeclaration;
}

/** @noRailsEquivalent PERMANENT */
export function isFunction(node: ts.Node): node is ts.FunctionDeclaration {
  return (node as Partial<ts.FunctionDeclaration>).parameters !== undefined;
}

const unitsOf = bySource((sourceFile) => {
  const units: Unit[] = [];
  const open = (root: ts.Node): void => {
    const nodes: ts.Node[] = [];
    const visit = (node: ts.Node): void => {
      if (node.kind === ts.SyntaxKind.HeritageClause) return;
      if (node !== root && (node.parent as Partial<ts.Block>).statements) return open(node);
      nodes.push(node);
      node.forEachChild(visit);
    };
    visit(root);
    const declared = namesIn(nodes)
      .filter(isBinding)
      .map((name) => ({ text: name.text, scope: scopeOf(name) }));
    const isAnonymous = ts.isClassDeclaration(root) && !root.name;
    if (ts.isExportAssignment(root) || isAnonymous)
      declared.push({ text: "default", scope: root.parent });
    if (root.kind === ts.SyntaxKind.ReturnStatement) {
      let fn = root.parent;
      while (!isFunction(fn) && !ts.isSourceFile(fn)) fn = fn.parent;
      const named = lastName(fn) === undefined ? fn.parent : fn;
      const text = named && lastName(named);
      if (text !== undefined && !(fn.parent && ts.isClassDeclaration(fn.parent)))
        declared.push({ text, scope: scopeOf(named) });
    }
    const names = nodes
      .filter((node) => ts.isIdentifier(node) || ts.isStringLiteral(node))
      .map((node) => node as ts.Identifier)
      .filter((name) => (holderOf(name) ? isImported(name) : ts.isIdentifier(name)))
      .filter((name) => holderOf(name) !== undefined || (!isMemberName(name) && !isBinding(name)));
    units.push({ root, nodes, names, declared });
  };
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) open(statement);
  }
  return units;
});

function isWithin(node: ts.Node, scope: ts.Node): boolean {
  return ts.isSourceFile(scope) || (scope.pos <= node.pos && node.end <= scope.end);
}

function uses(user: Unit, declarer: Unit): boolean {
  return declarer.declared.some(
    ({ text, scope }) =>
      isWithin(user.root, scope) &&
      user.names.some((name) => name.text === text && !holderOf(name)),
  );
}

/** @noRailsEquivalent PERMANENT */
export function declarationsOf({ sourceFile, name }: Linked): ts.Node[] {
  return unitsOf(sourceFile)
    .filter(({ declared }) =>
      declared.some(({ text, scope }) => text === name && ts.isSourceFile(scope)),
    )
    .map(({ root }) => root);
}

const usersByLink = new WeakMap<Link, Map<string, ts.Identifier[]>>();

/** @noRailsEquivalent PERMANENT */
export function usersOf({ sourceFile, name }: Linked, link: Link): ts.Identifier[] {
  const byTarget = usersByLink.get(link) ?? new Map<string, ts.Identifier[]>();
  usersByLink.set(link, byTarget);
  const key = `${sourceFile.fileName}#${name}`;
  const cached = byTarget.get(key);
  if (cached) return cached;
  const text = `(?<![\\w$])${name.replaceAll("$", "\\$")}(?![\\w$])`;
  const rename = new RegExp(`${text}\\s+as\\b|\\bdefault\\s[\\s(]*(\\w+\\s+)*${text}`);
  const isRenamed = name === "default" || link.sources.some((source) => rename.test(source.text));
  const users = link.sources
    .filter((source) => isRenamed || source.text.includes(name))
    .flatMap((source) => unitsOf(source.sourceFile).flatMap(({ names }) => names))
    .filter((user) => (isRenamed || user.text === name) && isImported(user))
    .filter((user) => {
      const target = link(user);
      return target?.name === name && target.sourceFile.fileName === sourceFile.fileName;
    });
  byTarget.set(key, users);
  return users;
}

function unitAt(node: ts.Node): Unit[] {
  const units = unitsOf(node.getSourceFile());
  return units.filter(({ root }) => isWithin(node, root)).slice(0, 1);
}

function classNamed(expression: ts.Node, link: Link): ts.ClassDeclaration | undefined {
  const name = ts.isPropertyAccessExpression(expression) ? expression.name : expression;
  if (!ts.isIdentifier(name)) return undefined;
  const bound = name === expression ? bindingOf(name) : undefined;
  if (bound && ts.isClassDeclaration(bound.parent)) return bound.parent;
  const { propertyName = bound } = (bound?.parent ?? {}) as Partial<ts.BindingElement>;
  const taken = (propertyName ?? name) as ts.Identifier;
  const target = isImported(taken) ? link(taken) : undefined;
  return target && declarationsOf(target).find(ts.isClassDeclaration);
}

function ancestorsOf(cls: ts.ClassDeclaration, link: Link): Set<ts.ClassDeclaration> {
  const ancestors = new Set([cls]);
  for (const { heritageClauses } of ancestors) {
    const clause = heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword);
    const { expression } = (clause?.types[0] ?? {}) as Partial<ts.ExpressionWithTypeArguments>;
    const superclass = expression && classNamed(expression, link);
    if (superclass) ancestors.add(superclass);
  }
  return ancestors;
}

function isStatic(member: ts.Node): boolean {
  const { modifiers } = member as Partial<ts.MethodDeclaration>;
  return modifiers?.some(({ kind }) => kind === ts.SyntaxKind.StaticKeyword) ?? false;
}

function functionOf(member: ts.Node | undefined): ts.FunctionDeclaration | undefined {
  const { initializer } = (member ?? {}) as Partial<ts.PropertyDeclaration>;
  const fn = initializer ? unwrapped(initializer) : member;
  return fn && isFunction(fn) ? fn : undefined;
}

function staticNamed(
  classes: Iterable<ts.ClassDeclaration>,
  name: string,
): ts.ClassElement | undefined {
  return [...classes]
    .flatMap(({ members }) => members)
    .find((member) => isStatic(member) && lastName(member) === name);
}

function calledStatics(cls: ts.ClassDeclaration, name: ts.Node, link: Link): Set<ts.ClassElement> {
  const called: { method: ts.ClassElement; self: ts.ClassDeclaration }[] = [];
  const call = (self: ts.ClassDeclaration, node: ts.Node, isSuper = false): void => {
    const access = wrapping(holderOf(node) ? node.parent : node).parent;
    if (!ts.isPropertyAccessExpression(access)) return;
    const { parent: used } = wrapping(access);
    const isBound =
      ts.isPropertyAccessExpression(used) && /^(call|apply|bind)$/.test(used.name.text);
    if (!isBound && !ts.isCallExpression(used)) return;
    const from = isSuper ? staticClass(node) : self;
    const classes = from ? [...ancestorsOf(from, link)].slice(+isSuper) : [];
    const method = staticNamed(classes, access.name.text);
    if (
      !method ||
      !functionOf(method) ||
      called.some((c) => c.method === method && c.self === self)
    )
      return;
    called.push({ method, self });
  };
  call(cls, name);
  for (const { method, self } of called) {
    for (const node of nodesIn(method)) {
      if (node.kind === ts.SyntaxKind.ThisKeyword) call(self, node);
      else if (node.kind === ts.SyntaxKind.SuperKeyword) call(self, node, true);
      else if (ts.isIdentifier(node) && !holderOf(node)) {
        const owner = classNamed(node, link);
        if (owner) call(owner, node);
      }
    }
  }
  return new Set(called.map(({ method }) => method));
}

const accessesOf = bySource((sourceFile) =>
  nodesIn(sourceFile).filter(ts.isPropertyAccessExpression),
);

function isCallTo(
  { expression, name }: ts.PropertyAccessExpression,
  method: ts.ClassElement,
  link: Link,
): boolean {
  const holder = unwrapped(expression);
  const { ThisKeyword, SuperKeyword } = ts.SyntaxKind;
  const isSuper = holder.kind === SuperKeyword;
  const isOwn = isSuper || holder.kind === ThisKeyword;
  const cls = isOwn ? staticClass(holder) : classNamed(holder, link);
  if (!cls) return false;
  if (staticNamed([...ancestorsOf(cls, link)].slice(+isSuper), name.text) === method) return true;
  return isOwn && !isSuper && ancestorsOf(method.parent as ts.ClassDeclaration, link).has(cls);
}

/** @noRailsEquivalent PERMANENT */
export function argumentsTo(bound: ts.Identifier, link: Link): ts.Expression[] {
  const param = ownerOf(bound) as ts.ParameterDeclaration;
  if (param.kind !== ts.SyntaxKind.Parameter) return [];
  const fn = param.parent as ts.FunctionDeclaration;
  const { parent: holder } = wrapping(fn);
  const method = (ts.isPropertyDeclaration(holder) ? holder : fn) as ts.ClassElement;
  if (!ts.isClassDeclaration(method.parent)) return [];
  const name = lastName(method);
  if (!name || !isStatic(method)) return [];
  const at = fn.parameters.filter((p) => p.name.getText() !== "this").indexOf(param);
  const { propertyName = bound, parent } = bound.parent as ts.BindingElement;
  const key = parent.parent === (param as ts.Node) ? lastName(propertyName) : undefined;
  const takenFrom = (arg: ts.Expression): ts.Expression[] => {
    const literal = unwrapped(arg);
    if (key === undefined || !ts.isObjectLiteralExpression(literal)) return [arg];
    const properties = [...literal.properties] as ts.PropertyAssignment[];
    if (properties.some((property) => lastName(property) === undefined)) return [arg];
    const property = properties.find((property) => lastName(property) === key);
    if (!property) return [];
    return [property.initializer ?? (property.name as ts.Identifier)];
  };
  return link.sources
    .filter(({ text }) => text.includes(name))
    .filter(({ fileName }) => fileName !== bound.getSourceFile().fileName)
    .flatMap(({ sourceFile }) => accessesOf(sourceFile))
    .filter((access) => access.name.text === name && isCallTo(access, method, link))
    .flatMap((access) => {
      const { parent: call } = wrapping(access);
      if (ts.isPropertyAccessExpression(call) && ts.isCallExpression(call.parent))
        return /^(call|apply|bind)$/.test(call.name.text) ? [...call.parent.arguments] : [];
      if (!ts.isCallExpression(call)) return [];
      const { expression: callee, arguments: args } = call;
      if (unwrapped(callee) !== access) {
        const receiver = ts.isPropertyAccessExpression(callee) ? [callee.expression] : [];
        return [...receiver, ...args.filter((arg) => unwrapped(arg) !== access)];
      }
      if (args.some(({ kind }) => kind === ts.SyntaxKind.SpreadElement)) return [...args];
      return args.slice(at, param.dotDotDotToken ? undefined : at + 1).flatMap(takenFrom);
    });
}

/** @noRailsEquivalent PERMANENT */
export function calledFunctions(call: ts.CallExpression, link: Link): ts.FunctionDeclaration[] {
  const callee = unwrapped(call.expression);
  const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
  if (!ts.isIdentifier(name)) return [];
  let found: (ts.Node | undefined)[];
  const target = isImported(name) ? link(name) : undefined;
  if (target) {
    const names = namesIn(declarationsOf(target).flatMap(nodesIn));
    const bound = names.filter((n) => isBinding(n) && n.text === target.name);
    found = bound.filter((n) => ts.isSourceFile(scopeOf(n))).map(({ parent }) => parent);
  } else if (name === callee) found = [bindingOf(name)?.parent];
  else {
    const cls = classNamed(unwrapped((callee as ts.PropertyAccessExpression).expression), link);
    found = [cls && staticNamed(ancestorsOf(cls, link), name.text)];
  }
  return found.flatMap((node) => {
    const { initializer } = (node ?? {}) as Partial<ts.VariableDeclaration>;
    const isConst = node?.kind === ts.SyntaxKind.VariableDeclaration;
    if (isConst && !/^const\b/.test(node!.parent.getText())) return [];
    const fn = isConst ? initializer && unwrapped(initializer) : node;
    return fn && isFunction(fn) && fn.body ? [fn] : [];
  });
}

/** @noRailsEquivalent PERMANENT */
export function importedNodes(
  start: ts.Node,
  link: Link,
  renamed: Renames,
  withStatics: boolean,
): ts.Node[] {
  const statics = new Set<ts.Node>();
  const inStatics = new Set<Unit>();
  const linked = new Set(unitAt(start));
  const callers = new Set(linked);
  const follow = (unit: Unit, isUp: boolean): void => {
    if (isUp && !callers.has(unit) && callers.add(unit)) linked.delete(unit);
    linked.add(unit);
  };
  for (const unit of linked) {
    const hasThis = unit.nodes.some(({ kind }) => kind === ts.SyntaxKind.ThisKeyword);
    for (const other of unitsOf(unit.root.getSourceFile())) {
      if (inStatics.has(unit) && ts.isClassDeclaration(other.root)) continue;
      const isUsed = uses(unit, other);
      const isAround = isWithin(unit.root, other.root) && (isUsed || hasThis);
      const isUp = isAround || uses(other, unit) || (isUsed && !other.nodes.some(isFunction));
      if (isUsed || isUp) follow(other, callers.has(unit) && isUp);
    }
    if (callers.has(unit) && !ts.isClassDeclaration(unit.root)) {
      for (const { text, scope } of unit.declared.filter(({ scope }) => ts.isSourceFile(scope))) {
        for (const user of usersOf({ sourceFile: scope.getSourceFile(), name: text }, link)) {
          if (user.text !== text) renamed.push([text, user.text]);
          for (const caller of unitAt(user)) follow(caller, true);
        }
      }
    }
    for (const name of unit.names) {
      const owner = withStatics && classNamed(holderOf(name) ? name.parent : name, link);
      for (const method of owner ? calledStatics(owner, name, link) : []) {
        for (const node of nodesIn(method)) statics.add(node);
        for (const other of unitsOf(method.getSourceFile()))
          if (isWithin(other.root, method) && inStatics.add(other)) follow(other, false);
      }
      const target = isImported(name) ? link(name) : undefined;
      if (!target) continue;
      if (target.name !== name.text) renamed.push([name.text, target.name]);
      const roots = declarationsOf(target);
      if (roots.some(ts.isClassDeclaration)) continue;
      for (const other of roots.flatMap(unitAt)) follow(other, false);
    }
  }
  const nodes = [...linked].flatMap(({ nodes }) => nodes);
  const isOther = (node: ts.Node): boolean => node.getSourceFile() !== start.getSourceFile();
  const others = new Set([...nodes, ...statics].filter(isOther));
  return others.size > 0 ? [...new Set([...others, ...statics])] : [];
}
