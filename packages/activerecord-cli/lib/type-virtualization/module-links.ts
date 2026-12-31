import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import { memo } from "./value-flow.js";
import {
  accessName,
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
  (name: Pick<ts.Identifier, "text">, from?: ts.Node): Linked | undefined;
  sources: readonly { fileName: string; text: string; sourceFile: ts.SourceFile }[];
  declares(source: ts.Expression, name: string, targets: () => ts.Node[]): boolean;
}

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

const usersByLink = bySource((_: Link) => new Map<string, ts.Identifier[]>());

/** @noRailsEquivalent PERMANENT */
export function usersOf({ sourceFile, name }: Linked, link: Link): ts.Identifier[] {
  const byTarget = usersByLink(link);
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

/** @noRailsEquivalent PERMANENT */
export function calledStatics(cls: ts.ClassDeclaration, name: ts.Node, link: Link): Set<ts.Node> {
  const called: { method: ts.ClassElement; self: ts.ClassDeclaration }[] = [];
  const call = (self: ts.ClassDeclaration, node: ts.Node, isSuper = false): void => {
    const access = wrapping(holderOf(node) ? node.parent : node).parent;
    const { elements } = ((access as Partial<ts.VariableDeclaration>).name ??
      {}) as Partial<ts.ObjectBindingPattern>;
    const taken = elements?.map(({ propertyName, name }) => lastName(propertyName ?? name));
    const from = isSuper ? staticClass(node) : self;
    const classes = from ? [...ancestorsOf(from, link)].slice(+isSuper) : [];
    for (const name of isAccess(access) ? [accessName(access)] : (taken ?? [])) {
      const method = name === undefined ? undefined : staticNamed(classes, name);
      if (!method || !functionOf(method)) continue;
      if (!called.some((c) => c.method === method && c.self === self))
        called.push({ method, self });
    }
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

const membersOf = bySource((sourceFile) => {
  const members = new Map<string, ts.Node[]>();
  for (const name of sourceFile.statements.flatMap(nodesIn)) {
    const text = lastName(name);
    if (!text || (name as Partial<ts.NamedMemberBase>).name || !holderOf(name)) continue;
    members.set(text, [...(members.get(text) ?? []), name]);
  }
  return members;
});

function usersOfStatic(member: ts.ClassElement, link: Link): ts.Node[] {
  const name = lastName(member);
  const isRelated = (holder: ts.Expression): boolean => {
    const isOwn = /^(This|Super)Keyword$/.test(ts.SyntaxKind[holder.kind]);
    const cls = isOwn ? staticClass(holder) : classNamed(holder, link);
    const owner = member.parent as ts.ClassDeclaration;
    return !!cls && (ancestorsOf(cls, link).has(owner) || ancestorsOf(owner, link).has(cls));
  };
  return link.sources
    .filter(({ text }) => name !== undefined && text.includes(name))
    .flatMap(({ sourceFile }) => membersOf(sourceFile).get(name!) ?? [])
    .filter((used) => isRelated(holderOf(used)!));
}

const defaultNames = bySource((sourceFile) => {
  const names = new Map<ts.Node, ts.Identifier>();
  for (const statement of sourceFile.statements) {
    const node = ts.isExportAssignment(statement) ? unwrapped(statement.expression) : statement;
    const { name, members } = node as Partial<ts.ClassDeclaration>;
    if (name || !(members || isFunction(node))) continue;
    const { pos } = node;
    const at = { pos, end: pos, getSourceFile: () => sourceFile };
    const named = { kind: ts.SyntaxKind.Identifier, text: "default", parent: node, ...at };
    names.set(node, named as Partial<ts.Identifier> as ts.Identifier);
  }
  return names;
});

/** @noRailsEquivalent PERMANENT */
export function defaultName(node: ts.Node): ts.Identifier | undefined {
  return ts.isSourceFile(node) ? undefined : defaultNames(node.getSourceFile()).get(node);
}

/** @noRailsEquivalent PERMANENT */
export const importedBinding = bySource((link: Link) =>
  memo((name: ts.Identifier) => {
    const target = isImported(name) ? link(name) : undefined;
    return target && declaredAs(target);
  }),
);

/** @noRailsEquivalent PERMANENT */
export function exportOf(module: ts.Node, text: string, link: Link): ts.Identifier | undefined {
  const [specifier] = ts.isCallExpression(module) ? module.arguments : [module];
  const target = specifier && link({ text }, specifier);
  return target && declaredAs(target);
}

function declaredAs(target: Linked): ts.Identifier | undefined {
  const names = namesIn(declarationsOf(target).flatMap(nodesIn));
  const isDeclared = (name: ts.Identifier): boolean =>
    isBinding(name) && name.text === target.name && ts.isSourceFile(scopeOf(name));
  if (target.name !== "default") return names.find(isDeclared);
  return [...defaultNames(target.sourceFile).values()][0];
}

/** @noRailsEquivalent PERMANENT */
export function memberOf(access: ts.Node): ts.Identifier | undefined {
  const { name, argumentExpression: key } = access as ts.PropertyAccessExpression &
    ts.ElementAccessExpression;
  return name ?? (ts.isStringLiteral(key) ? key : undefined);
}

const neighborsOf = bySource((sourceFile) => {
  const units = unitsOf(sourceFile);
  return memo((unit: Unit) => {
    const hasThis = ({ nodes }: Unit): boolean =>
      nodes.some(({ kind }) => kind === ts.SyntaxKind.ThisKeyword);
    return units.flatMap((other) => {
      const isUsed = uses(unit, other);
      const isAround = isWithin(unit.root, other.root) && (isUsed || hasThis(unit));
      const isUp = isAround || uses(other, unit) || (isUsed && !other.nodes.some(isFunction));
      const isInner = isWithin(other.root, unit.root) && !ts.isClassDeclaration(unit.root);
      return isUsed || isUp || (isInner && hasThis(other)) ? [{ other, isUp }] : [];
    });
  });
});

const reachedBy = bySource((link: Link) =>
  memo((unit: Unit) => {
    const statics = new Set<ts.Node>();
    const units: Unit[] = [];
    for (const name of unit.names) {
      const owner = classNamed(holderOf(name) ? name.parent : name, link);
      for (const method of owner ? calledStatics(owner, name, link) : []) statics.add(method);
      const isNew = ts.isNewExpression(name.parent);
      const isHeld = !isAccess(wrapping(holderOf(name) ? name.parent : name).parent);
      for (const { members } of owner && isHeld ? ancestorsOf(owner, link) : [])
        for (const member of members) if (isStatic(member) !== isNew) statics.add(member);
      const target = isImported(name) ? link(name) : undefined;
      const roots = target ? declarationsOf(target) : [];
      if (!roots.some(ts.isClassDeclaration)) units.push(...roots.flatMap(unitAt));
    }
    return { statics, units };
  }),
);

const callersOf = bySource((link: Link) =>
  memo(({ root, declared }: Unit): readonly Unit[] => {
    let member = root;
    while (member.parent && !ts.isClassDeclaration(member.parent)) member = member.parent;
    const members = ts.isClassDeclaration(root) ? [...root.members] : [member as ts.ClassElement];
    if (member.parent || ts.isClassDeclaration(root)) {
      const statics = members.filter((m) => isStatic(m) && functionOf(m));
      return statics.flatMap((m) => usersOfStatic(m, link)).flatMap(unitAt);
    }
    return declared
      .filter(({ scope }) => ts.isSourceFile(scope))
      .flatMap(({ text, scope }) =>
        usersOf({ sourceFile: scope.getSourceFile(), name: text }, link),
      )
      .flatMap(unitAt);
  }),
);

const importedBy = bySource((link: Link) => {
  const known = new Map<string, ReadonlySet<ts.Node>>();
  return memo((isWhole: boolean) => memo((start: Unit) => nodesFrom(start, link, isWhole, known)));
});

/** @noRailsEquivalent PERMANENT */
export function importedNodes(start: ts.Node, link: Link, isWhole: boolean): ReadonlySet<ts.Node> {
  return importedBy(link)(isWhole)(unitAt(start)[0] ?? unitsOf(start.getSourceFile())[0]);
}

function nodesFrom(
  start: Unit,
  link: Link,
  isWhole: boolean,
  known: Map<string, ReadonlySet<ts.Node>>,
): ReadonlySet<ts.Node> {
  const statics = new Set<ts.Node>();
  const inStatics = new Set<Unit>();
  const file = start.root.getSourceFile();
  const linked = new Set([start, ...(isWhole ? unitsOf(file) : [])]);
  const callers = new Set([start]);
  const follow = (unit: Unit, isUp: boolean): void => {
    if (isUp && !callers.has(unit) && callers.add(unit)) linked.delete(unit);
    linked.add(unit);
  };
  for (const unit of linked) {
    for (const { other, isUp } of neighborsOf(unit.root.getSourceFile())(unit)) {
      if (inStatics.has(unit) && ts.isClassDeclaration(other.root)) continue;
      follow(other, callers.has(unit) && isUp);
    }
    for (const caller of callers.has(unit) ? callersOf(link)(unit) : []) follow(caller, true);
    const reached = reachedBy(link)(unit);
    for (const method of isWhole ? reached.statics : []) {
      if (statics.has(method) || !statics.add(method)) continue;
      for (const other of unitsOf(method.getSourceFile()))
        if (isWithin(other.root, method) && inStatics.add(other)) follow(other, false);
    }
    for (const other of reached.units) follow(other, false);
  }
  const others = [...linked].filter(({ root }) => root.getSourceFile() !== file);
  const roots = [...others.map(({ root }) => root), ...statics];
  const at = roots.map((root) => `${root.getSourceFile().fileName}:${root.pos}`);
  const nodes = others.flatMap(({ nodes }) => nodes);
  const id = at.sort().join();
  if (!known.has(id)) known.set(id, new Set([...nodes, ...[...statics].flatMap(nodesIn)]));
  return known.get(id)!;
}
