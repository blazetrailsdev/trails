import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import { isBinding, isMemberName, lastName, namesIn, nodesIn } from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export interface Linked {
  sourceFile: ts.SourceFile;
  name: string;
}

/** @noRailsEquivalent PERMANENT */
export interface Link {
  (name: ts.Identifier): Linked | undefined;
  sources: readonly { fileName: string; text: string; sourceFile: ts.SourceFile }[];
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
  const imports = importsOf(name.getSourceFile());
  if (!isMemberName(name)) return imports.get(name.text)?.[1] !== undefined;
  return imports.get(name.parent.getText().slice(0, -name.text.length - 1))?.length === 1;
}

interface Unit {
  root: ts.Node;
  nodes: ts.Node[];
  names: ts.Identifier[];
  declared: { text: string; scope: ts.Node }[];
}

function scopeOf(binding: ts.Node): ts.Node {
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
    if (root.kind === ts.SyntaxKind.ReturnStatement) {
      let fn = root.parent;
      while (!isFunction(fn) && !ts.isSourceFile(fn)) fn = fn.parent;
      const named = lastName(fn) === undefined ? fn.parent : fn;
      const text = named && lastName(named);
      if (text !== undefined) declared.push({ text, scope: scopeOf(named) });
    }
    const names = nodes
      .filter(ts.isIdentifier)
      .filter((name) => (isMemberName(name) ? isImported(name) : !isBinding(name)));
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
      user.names.some((name) => name.text === text && !isMemberName(name)),
  );
}

/** @noRailsEquivalent PERMANENT */
export function bindingOf(
  name: ts.Identifier,
): { binding: ts.Identifier; scope: ts.Node } | undefined {
  return namesIn(nodesIn(name.getSourceFile()))
    .filter((node) => node.text === name.text && isBinding(node))
    .map((binding) => ({ binding, scope: scopeOf(binding) }))
    .filter(({ scope }) => isWithin(name, scope))
    .sort((a, b) => a.scope.end - a.scope.pos - (b.scope.end - b.scope.pos))[0];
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
  const rename = new RegExp(`${text}\\s+as\\b|\\bdefault\\s+(\\w+\\s+)*${text}`);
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

/** @noRailsEquivalent PERMANENT */
export function importedNodes(start: ts.Node, link: Link, renamed: Renames): ts.Node[] {
  const linked = new Set(unitAt(start));
  const callers = new Set(linked);
  const follow = (unit: Unit, isUp: boolean): void => {
    if (isUp && !callers.has(unit) && callers.add(unit)) linked.delete(unit);
    linked.add(unit);
  };
  for (const unit of linked) {
    const hasThis = unit.nodes.some(({ kind }) => kind === ts.SyntaxKind.ThisKeyword);
    for (const other of unitsOf(unit.root.getSourceFile())) {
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
      if (roots.some(ts.isClassDeclaration)) continue;
      for (const other of roots.flatMap(unitAt)) follow(other, false);
    }
  }
  return [...linked]
    .filter(({ root }) => root.getSourceFile() !== start.getSourceFile())
    .flatMap(({ nodes }) => nodes);
}
