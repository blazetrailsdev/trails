import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import {
  isBinding,
  isMemberName,
  isWrapped,
  lastName,
  namesIn,
  nodesIn,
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

/** @noRailsEquivalent PERMANENT */
export function isLoaded(name: ts.Identifier): boolean {
  const owner = ownerOf(name);
  const source = sourceOf(owner);
  const bound = source && ts.isIdentifier(source) ? bindingOf(source) : undefined;
  if (bound) return bound.pos < name.pos && isLoaded(bound);
  const isLoop = /^for( await|[^)]* of await)\b/.test(owner.parent.parent?.getText() ?? "");
  const { kind, initializer } = owner as ts.ParameterDeclaration;
  const isThen = kind === ts.SyntaxKind.Parameter && source !== undefined && !initializer;
  return isLoop || isThen || source?.kind === ts.SyntaxKind.AwaitExpression;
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
  while (
    !(node as Partial<ts.Block>).statements &&
    !isFunction(node) &&
    !/^For/.test(ts.SyntaxKind[node.kind])
  ) {
    node = node.parent;
  }
  return node;
}

function isFunction(node: ts.Node): node is ts.FunctionDeclaration {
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
    if (ts.isExportAssignment(root)) declared.push({ text: "default", scope: root.parent });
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

function calledStatics(cls: ts.ClassDeclaration, name: ts.Node): Set<ts.ClassElement> {
  const called = new Set([calledStatic(cls, name)].filter((method) => method !== undefined));
  for (const method of called) {
    for (const node of nodesIn(method)) {
      const isThis = node.kind === ts.SyntaxKind.ThisKeyword;
      if (!isThis && (!ts.isIdentifier(node) || holderOf(node))) continue;
      const owners = isThis
        ? [method.parent as ts.ClassDeclaration]
        : declarationsOf({ sourceFile: node.getSourceFile(), name: lastName(node)! });
      for (const owner of owners.filter(ts.isClassDeclaration)) {
        const next = calledStatic(owner, node);
        if (next) called.add(next);
      }
    }
  }
  return called;
}

function calledStatic(cls: ts.ClassDeclaration, name: ts.Node): ts.ClassElement | undefined {
  let used = holderOf(name) ? name.parent : name;
  while (isWrapped(used.parent)) used = used.parent;
  const { parent: access } = used;
  if (!ts.isPropertyAccessExpression(access) || !ts.isCallExpression(access.parent))
    return undefined;
  return cls.members.find((member) => {
    const { modifiers } = member as Partial<ts.MethodDeclaration>;
    const isStatic = modifiers?.some(({ kind }) => kind === ts.SyntaxKind.StaticKeyword);
    return isStatic && lastName(member) === access.name.text;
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
      const target = isImported(name) ? link(name) : undefined;
      if (!target) continue;
      if (target.name !== name.text) renamed.push([name.text, target.name]);
      const roots = declarationsOf(target);
      const cls = roots.find(ts.isClassDeclaration);
      for (const method of cls && withStatics ? calledStatics(cls, name) : []) {
        for (const node of nodesIn(method)) statics.add(node);
        for (const other of unitsOf(target.sourceFile))
          if (isWithin(other.root, method) && inStatics.add(other)) follow(other, false);
      }
      if (cls) continue;
      for (const other of roots.flatMap(unitAt)) follow(other, false);
    }
  }
  const nodes = [...linked].flatMap(({ nodes }) => nodes);
  return [...new Set([...nodes, ...statics])].filter(
    (node) => node.getSourceFile() !== start.getSourceFile(),
  );
}
