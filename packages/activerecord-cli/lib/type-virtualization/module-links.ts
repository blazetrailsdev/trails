import * as ts from "./ts-ast.js";
import { isBinding, isMemberName, lastName, namesIn } from "./walker.js";

/** @noRailsEquivalent PERMANENT */
export interface Linked {
  sourceFile: ts.SourceFile;
  name: string;
}

/** @noRailsEquivalent PERMANENT */
export type Link = (name: ts.Identifier) => Linked | undefined;

const importsBySource = new WeakMap<ts.SourceFile, Map<string, boolean>>();

function importsOf(sourceFile: ts.SourceFile): Map<string, boolean> {
  let imports = importsBySource.get(sourceFile);
  if (imports) return imports;
  imports = new Map();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const { name, namedBindings } = statement.importClause ?? {};
    if (name) imports.set(name.text, false);
    if (namedBindings && ts.isNamespaceImport(namedBindings)) {
      imports.set(namedBindings.name.text, true);
    } else if (namedBindings && ts.isNamedImports(namedBindings)) {
      for (const el of namedBindings.elements) imports.set(el.name.text, false);
    }
  }
  importsBySource.set(sourceFile, imports);
  return imports;
}

/** @noRailsEquivalent PERMANENT */
export function isImported(name: ts.Identifier): boolean {
  const imports = importsOf(name.getSourceFile());
  if (!isMemberName(name)) return imports.get(name.text) === false;
  return imports.get(name.parent.getText().slice(0, -name.text.length - 1)) === true;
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

const unitsBySource = new WeakMap<ts.SourceFile, Unit[]>();

function unitsOf(sourceFile: ts.SourceFile): Unit[] {
  const cached = unitsBySource.get(sourceFile);
  if (cached) return cached;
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
  unitsBySource.set(sourceFile, units);
  return units;
}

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
export function declarationsOf({ sourceFile, name }: Linked): ts.Node[] {
  return unitsOf(sourceFile)
    .filter(({ declared }) =>
      declared.some(({ text, scope }) => text === name && ts.isSourceFile(scope)),
    )
    .map(({ root }) => root);
}

/** @noRailsEquivalent PERMANENT */
export function importedNodes(start: ts.Node, link: Link, renamed: Map<string, string>): ts.Node[] {
  const from = start.getSourceFile();
  const linked = new Set(
    unitsOf(from)
      .filter(({ root }) => isWithin(start, root))
      .slice(0, 1),
  );
  for (const unit of linked) {
    const units = unitsOf(unit.root.getSourceFile());
    for (const other of units) if (uses(unit, other) || uses(other, unit)) linked.add(other);
    for (const name of unit.names) {
      const target = isImported(name) ? link(name) : undefined;
      if (!target) continue;
      if (target.name !== name.text) renamed.set(name.text, target.name);
      const roots = declarationsOf(target);
      if (roots.some(ts.isClassDeclaration)) continue;
      for (const other of unitsOf(target.sourceFile)) {
        if (roots.includes(other.root)) linked.add(other);
      }
    }
  }
  return [...linked].flatMap(({ root, nodes }) => (root.getSourceFile() === from ? [] : nodes));
}
