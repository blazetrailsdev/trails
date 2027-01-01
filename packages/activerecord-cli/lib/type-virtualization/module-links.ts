import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import { memo, returnsOf, writtenFrom } from "./value-flow.js";
import {
  accessName,
  isAccess,
  isBinding,
  isMemberName,
  isWritten,
  lastName,
  namesIn,
  nodesIn,
  unwrapped,
  wrapping,
  isWrapped,
} from "./walker.js";

type ClassNode = ts.ClassDeclaration | ts.ClassExpression;

/** @noRailsEquivalent PERMANENT */
export interface Linked {
  sourceFile: ts.SourceFile;
  name: string;
}

/** @noRailsEquivalent PERMANENT */
export interface Link {
  (name: Pick<ts.Identifier, "text">, from?: ts.Node): Linked | undefined;
  sources: readonly { fileName: string; text: string; sourceFile: ts.SourceFile }[];
  exported(module: ts.Node): string[];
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
    const isDefault = ts.isClassDeclaration(root) || ts.isFunctionDeclaration(root);
    const isAnonymous = isDefault && !root.name;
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

/** @noRailsEquivalent PERMANENT */
export const valuesOf = bySource((link: Link) =>
  guarded(
    (node: ts.Node) => valuesIn(node, link),
    (node) => [node],
  ),
);

function guarded<K, V>(find: (key: K) => V, inside: (key: K) => V): (key: K) => V {
  const pending = new Set<K>();
  const found = memo((key: K) => {
    pending.add(key);
    const value = find(key);
    pending.delete(key);
    return value;
  });
  return (key) => (pending.has(key) ? inside(key) : found(key));
}

function valuesIn(node: ts.Node, link: Link, seen = new Set<ts.Node>()): ts.Node[] {
  if (isWrapped(node)) {
    const { type } = node as Partial<ts.AsExpression>;
    return [...typesIn(type), ...valuesIn(node.expression, link, seen)];
  }
  if (seen.has(node)) return [];
  seen.add(node);
  const through = (nodes: readonly ts.Node[]): ts.Node[] =>
    nodes.flatMap((n) => valuesIn(n, link, seen));
  const heldIn = (declaration: ts.Node): ts.Node[] => {
    const { name, initializer, type } = declaration as Partial<ts.VariableDeclaration>;
    if (!/^(Var|Param|Property[DA])/.test(ts.SyntaxKind[declaration.kind])) return [declaration];
    const written = name && ts.isIdentifier(name) && isBinding(name) ? assignmentsTo(name) : [];
    const isMember = /^Property/.test(ts.SyntaxKind[declaration.kind]);
    const own = isMember ? membersAssigned(lastName(name), link) : [];
    const loop = declaration.parent.parent as Partial<ts.ForOfStatement> | undefined;
    const isLooped = loop?.kind === ts.SyntaxKind.ForOfStatement && !initializer;
    const items = isLooped ? through([loop.expression!]).flatMap(elementsOf) : [];
    const values = [...(initializer ? [initializer] : []), ...written.map(({ value }) => value)];
    const isOpen = declaration.kind === ts.SyntaxKind.Parameter || written.some((w) => w.taken);
    const held = through([...values, ...own, ...items, ...typesIn(type)]);
    return isOpen || isLooped || held.length === 0 ? [...held, declaration] : held;
  };
  const name = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (ts.isIdentifier(name)) {
    const bound = name === node ? bindingOf(name) : undefined;
    const { propertyName = bound } = (bound?.parent ?? {}) as Partial<ts.BindingElement>;
    const taken = (propertyName ?? name) as ts.Identifier;
    const target = isImported(taken) ? link(taken) : undefined;
    const { parent } = (target ? declaredAs(target) : bound) ?? {};
    if (parent) return heldIn(parent);
  }
  if (isAccess(node)) {
    const key = accessName(node);
    const holders = through([node.expression]);
    const members = holders.flatMap((held): ts.Node[] => {
      if (ts.isModuleDeclaration(held)) {
        const names = namesIn(nodesIn(held)).filter(isBinding);
        const isOwn = (n: ts.Identifier): boolean => scopeOf(n).parent === held && n.text === key;
        return names.filter(isOwn).map(({ parent }) => parent);
      }
      if (ts.isObjectLiteralExpression(held))
        return held.properties.filter((property) => lastName(property) === key);
      const around = isSelf(held) ? memberAround(held) : undefined;
      const isStaticHeld = around ? isStatic(around) : isClass(held);
      const cls = (around?.parent ?? held) as ClassNode;
      return (isStaticHeld ? [cls] : instanceClasses([held], link)).flatMap((from) => {
        const all = [...ancestorsOf(from, link)];
        const own = nearest(all, key, isStaticHeld);
        return own.length > 0 || isStaticHeld ? own : all.flatMap((c) => propertiesIn(c, key));
      });
    });
    const items = /^\d*$/.test(key ?? "") ? holders.flatMap(elementsOf) : [];
    if (items.length > 0) return [...through(items), node];
    return members.length > 0 ? members.flatMap(heldIn) : [node];
  }
  if (ts.isCallExpression(node)) {
    const functions = through([node.expression]).filter(isFunction);
    return functions.length > 0 ? through(functions.flatMap(returnsOf)) : [node];
  }
  const { whenTrue, whenFalse } = node as Partial<ts.ConditionalExpression>;
  if (whenTrue && whenFalse) return through([whenTrue, whenFalse]);
  if (ts.isBinaryExpression(node) && /^(=|(\?\?|\|\||&&)=?)$/.test(node.operatorToken.getText()))
    return through([node.left, node.right]);
  return [node];
}

function elementsOf(list: ts.Node): ts.Node[] {
  return ts.isArrayLiteralExpression(list) ? [...list.elements] : [];
}

function membersAssigned(name: string | undefined, link: Link): ts.Node[] {
  return (name === undefined ? [] : accessesOf(name, link)).flatMap((node) => {
    const written = writtenFrom(isAccess(node) ? node : node.parent);
    return written ? (written.nested ? node : written.value) : [];
  });
}

function propertiesIn(cls: ClassNode, name: string | undefined): ts.Node[] {
  return cls.members
    .filter(({ kind }) => kind === ts.SyntaxKind.Constructor)
    .flatMap((member) => [...(member as ts.ConstructorDeclaration).parameters])
    .filter(({ modifiers, name: own }) => modifiers?.length && lastName(own) === name);
}

function typesIn(type: ts.Node | undefined): ts.TypeReferenceNode[] {
  return type ? nodesIn(type).filter(ts.isTypeReferenceNode) : [];
}

function isClass(node: ts.Node): node is ClassNode {
  return ts.isClassDeclaration(node) || node.kind === ts.SyntaxKind.ClassExpression;
}

/** @noRailsEquivalent PERMANENT */
export function classesNamed(expression: ts.Node, link: Link): ClassNode[] {
  return valuesOf(link)(expression).filter(isClass);
}

/** @noRailsEquivalent PERMANENT */
export function memberAround(node: ts.Node): ts.ClassElement | undefined {
  let member = node;
  const { HeritageClause } = ts.SyntaxKind;
  while (member.parent && (!isClass(member.parent) || member.kind === HeritageClause)) {
    member = member.parent;
    if (ts.isFunctionDeclaration(member) || ts.isFunctionExpression(member)) return undefined;
  }
  return member.parent && (member as ts.ClassElement);
}

function instanceClasses(values: readonly ts.Node[], link: Link): ClassNode[] {
  return values.flatMap((value) => {
    if (ts.isNewExpression(value)) return classesNamed(value.expression, link);
    if (isSelf(value)) {
      const around = memberAround(value);
      return around && !isStatic(around) ? [around.parent as ClassNode] : [];
    }
    const types = /Type/.test(ts.SyntaxKind[value.kind]) ? typesIn(value) : [];
    return types.flatMap(({ typeName }) => classesNamed(typeName, link));
  });
}

function isUnread(value: ts.Node, link: Link): boolean {
  if (ts.isNewExpression(value)) return !valuesOf(link)(value.expression).every(isClass);
  if (isSelf(value)) return memberAround(value) === undefined;
  if (ts.isIdentifier(value)) return isImported(value);
  return /^(Param|Bind|Var|Prop|Get|Call|Await|Yield|Elem)/.test(ts.SyntaxKind[value.kind]);
}

function superclassesOf(expression: ts.Node, link: Link): ClassNode[] {
  const values = valuesOf(link)(expression);
  const calls = [expression, ...values].filter(ts.isCallExpression);
  if (calls.length === 0) return values.filter(isClass);
  const [{ expression: callee, arguments: args }] = calls;
  const mixins = valuesOf(link)(callee).filter(isFunction);
  const mixed = mixins.flatMap((mixin) => nodesIn(mixin).filter(isClass));
  return [...mixed, ...args.flatMap((arg) => superclassesOf(unwrapped(arg), link))];
}

const ancestorsIn = bySource((link: Link) =>
  guarded(
    (cls: ClassNode): ReadonlySet<ClassNode> => {
      const ancestors = new Set([cls]);
      for (const { heritageClauses } of ancestors) {
        const clause = heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword);
        const { expression } = (clause?.types[0] ?? {}) as Partial<ts.ExpressionWithTypeArguments>;
        for (const superclass of expression ? superclassesOf(expression, link) : [])
          ancestors.add(superclass);
      }
      return ancestors;
    },
    (cls) => new Set([cls]),
  ),
);

function ancestorsOf(cls: ClassNode, link: Link): ReadonlySet<ClassNode> {
  return ancestorsIn(link)(cls);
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

function nearest(
  classes: readonly ClassNode[],
  name: string | undefined,
  isStaticMember: boolean,
): ts.ClassElement[] {
  const key = `${isStaticMember}#${name}`;
  const cls = name === undefined ? undefined : classes.find((c) => namedMembers(c).has(key));
  return cls ? namedMembers(cls).get(key)! : [];
}

const namedMembers = bySource(({ members }: ClassNode) => {
  const named = new Map<string, ts.ClassElement[]>();
  for (const member of members) {
    const key = `${isStatic(member)}#${lastName(member)}`;
    named.set(key, [...(named.get(key) ?? []), member]);
  }
  return named;
});

interface Holder {
  from: ClassNode;
  isSuper: boolean;
  isMade?: boolean;
}

const isUsed = bySource((link: Link) =>
  memo(({ name, members, modifiers }: ClassNode): boolean => {
    const isDecorated = modifiers?.some(({ kind }) => kind === ts.SyntaxKind.Decorator);
    const statics = members.filter((m) => isStatic(m) || /Static/.test(ts.SyntaxKind[m.kind]));
    if (isDecorated || statics.some((member) => nodesIn(member).some(isSelf))) return true;
    if (!name || !ts.isSourceFile(scopeOf(name))) return true;
    const sourceFile = name.getSourceFile();
    const own = unitsOf(sourceFile).flatMap(({ names }) => names);
    const isOwn = (n: ts.Identifier): boolean => n !== name && bindingOf(n) === name;
    return [...own.filter(isOwn), ...usersOf({ sourceFile, name: name.text }, link)].some(
      ({ parent }) => !/^(Import|Export)S|^TypeRef/.test(ts.SyntaxKind[parent.kind]),
    );
  }),
);

type Holders = readonly (Holder | undefined)[];

const holdersIn = bySource((link: Link) =>
  memo((isStaticMember: boolean) =>
    memo((used: ts.Node): Holders => readHolders(used, isStaticMember, link)),
  ),
);

function holdersOf(used: ts.Node, isStaticMember: boolean, link: Link): Holders {
  return holdersIn(link)(isStaticMember)(used);
}

function readHolders(used: ts.Node, isStaticMember: boolean, link: Link): Holders {
  const access = isAccess(used) ? used : used.parent;
  const holder = isAccess(access) ? access.expression : holderOf(used);
  const values = holder ? valuesOf(link)(holder) : [];
  const isSuper = holder?.kind === ts.SyntaxKind.SuperKeyword;
  const around = values.filter(isSelf).map(memberAround);
  const own = around.flatMap((m) => (m && isStatic(m) ? [m.parent as ClassNode] : []));
  if (isStaticMember) return [...own, ...values.filter(isClass)].map((from) => ({ from, isSuper }));
  const named = values.flatMap((value) => {
    const isMade = ts.isNewExpression(value);
    return instanceClasses([value], link).map((from) => ({ from, isSuper, isMade }));
  });
  return values.some((v) => isUnread(v, link)) ? [...named, undefined] : named;
}

const heirsOf = bySource((link: Link) =>
  memo((owner: ClassNode): ClassNode[] => {
    const files = link.sources.filter(({ text }) => /\bextends\b/.test(text));
    const classes = files.flatMap((file) => membersOf(file.sourceFile).classes);
    return [owner, ...classes.filter((cls) => cls !== owner && ancestorsOf(cls, link).has(owner))];
  }),
);

function canReach(member: ts.ClassElement, holder: Holder, link: Link): boolean {
  const isHeir = (cls: ClassNode): boolean => isStatic(member) || isUsed(link)(cls);
  const heirs = holder.isMade ? [] : heirsOf(link)(member.parent as ClassNode).filter(isHeir);
  return [holder.from, ...heirs].some((cls) => isReached(member, holder, cls, link));
}

function isReached(member: ts.ClassElement, holder: Holder, cls: ClassNode, link: Link): boolean {
  const { from, isSuper } = holder;
  if (!ancestorsOf(cls, link).has(from)) return false;
  const classes = isSuper ? [...ancestorsOf(from, link)].slice(1) : [...ancestorsOf(cls, link)];
  return nearest(classes, lastName(member), isStatic(member)).includes(member);
}

function isInOneFile(a: ts.Node, b: ts.Node): boolean {
  return a.getSourceFile().fileName === b.getSourceFile().fileName;
}

/** @noRailsEquivalent PERMANENT */
export function isCallable(callee: ts.Node, member: ts.ClassElement, link: Link): boolean {
  const { expression: held } = callee as ts.PropertyAccessExpression;
  if (isInOneFile(callee, member) && (!isSelf(unwrapped(held)) || isStatic(member))) return true;
  const heirs = heirsOf(link)(member.parent as ClassNode);
  const own = memberAround(callee)?.parent;
  if (isInOneFile(callee, member)) return heirs.some((cls) => cls === own || isUsed(link)(cls));
  const holders = holdersOf(callee, isStatic(member), link);
  return holders.length === 0 || holders.some((held) => !held || canReach(member, held, link));
}

const runnersOf = bySource((link: Link) =>
  memo((name: string) => {
    const runners = new Map<ClassNode | undefined, Map<boolean, Holder | undefined>>();
    for (const used of accessesOf(name, link)) {
      for (const holder of holdersOf(used, false, link)) {
        if (!holder && !isNamed(used)) continue;
        const known = runners.get(holder?.from) ?? new Map<boolean, Holder | undefined>();
        runners.set(holder?.from, known.set(holder?.isSuper ?? false, holder));
      }
    }
    return runners;
  }),
);

const isRunOn = bySource((link: Link) =>
  memo((cls: ClassNode) =>
    memo((member: ts.ClassElement): boolean => {
      const runners = runnersOf(link)(lastName(member)!);
      return [undefined, ...ancestorsOf(cls, link)].some((from) =>
        [...(runners.get(from)?.values() ?? [])].some((holder) =>
          isReached(member, holder ?? { from: cls, isSuper: false }, cls, link),
        ),
      );
    }),
  ),
);

/** @noRailsEquivalent PERMANENT */
export function isRunBy(made: ts.Expression, member: ts.ClassElement, link: Link): boolean {
  const classes = classesNamed(made, link);
  if (classes.length === 0 || !isMethod(member) || isStatic(member)) return true;
  return isInOneFile(made, member) || classes.some((cls) => isRunOn(link)(cls)(member));
}

function isSelf(node: ts.Node): boolean {
  return /^(This|Super)Keyword$/.test(ts.SyntaxKind[node.kind]);
}

function isComputed(access: ts.Node): boolean {
  const { argumentExpression: key } = access as Partial<ts.ElementAccessExpression>;
  return key !== undefined && !ts.isNumericLiteral(key) && accessName(access) === undefined;
}

function isNamed(access: ts.Node): boolean {
  const { parent } = wrapping(access);
  return !isComputed(access) || (ts.isCallExpression(parent) && parent.arguments !== undefined);
}

/** @noRailsEquivalent PERMANENT */
export function calledStatics(cls: ClassNode, name: ts.Node, link: Link): Set<ts.Node> {
  const called: { method: ts.ClassElement; self: ClassNode }[] = [];
  const call = (self: ClassNode, node: ts.Node, isSuper = false): void => {
    const access = wrapping(holderOf(node) ? node.parent : node).parent;
    const { elements } = ((access as Partial<ts.VariableDeclaration>).name ??
      {}) as Partial<ts.ObjectBindingPattern>;
    const taken = elements?.map(({ propertyName, name }) => lastName(propertyName ?? name));
    const from = isSuper ? (memberAround(node)?.parent as ClassNode) : self;
    const classes = from ? [...ancestorsOf(from, link)].slice(+isSuper) : [];
    const all = (): (string | undefined)[] => classes.flatMap((c) => c.members.map(lastName));
    const names = isComputed(access) ? all() : isAccess(access) ? [accessName(access)] : taken;
    for (const name of new Set(names)) {
      const [method] = nearest(classes, name, true);
      if (!method || !functionOf(method)) continue;
      if (!called.some((c) => c.method === method && c.self === self))
        called.push({ method, self });
    }
  };
  call(cls, name);
  for (const { method, self } of called) {
    for (const node of nodesIn(method)) {
      if (isSelf(node)) call(self, node, node.kind === ts.SyntaxKind.SuperKeyword);
      else if (ts.isIdentifier(node) && !holderOf(node) && !isBinding(node)) {
        for (const held of valuesOf(link)(node))
          if (isSelf(held)) call(self, node);
          else if (isClass(held)) call(held, node);
      }
    }
  }
  return new Set(called.map(({ method }) => method));
}

const membersOf = bySource((sourceFile) => {
  const members = new Map<string, ts.Node[]>();
  const news: ts.NewExpression[] = [];
  const classes: ClassNode[] = [];
  for (const node of sourceFile.statements.flatMap(nodesIn)) {
    if (ts.isNewExpression(node)) news.push(node);
    if (isClass(node)) classes.push(node);
    const { name } = node as Partial<ts.NamedMemberBase>;
    const isKeyed = isAccess(node) && !name;
    const own = isKeyed ? accessName(node) : name || !holderOf(node) ? undefined : lastName(node);
    const text = isComputed(node) ? "" : own;
    if (text !== undefined) members.set(text, [...(members.get(text) ?? []), node]);
  }
  return { members, news, classes };
});

const accessesIn = bySource((link: Link) =>
  memo((name: string): readonly ts.Node[] =>
    link.sources
      .filter(({ text }) => text.includes(name) || /\]\s*\(/.test(text))
      .flatMap(({ sourceFile }) => [name, ""].map((key) => membersOf(sourceFile).members.get(key)))
      .flatMap((used) => used ?? []),
  ),
);

function accessesOf(name: string, link: Link): readonly ts.Node[] {
  return accessesIn(link)(name);
}

function usersOfMember(member: ts.ClassElement, link: Link): ts.Node[] {
  const name = lastName(member);
  const owner = member.parent as ClassNode;
  if (member.kind === ts.SyntaxKind.Constructor) {
    return link.sources
      .filter(({ text }) => /\bnew\b/.test(text))
      .flatMap(({ sourceFile }) => membersOf(sourceFile).news)
      .filter(({ expression }) =>
        classesNamed(expression, link).some((cls) => ancestorsOf(cls, link).has(owner)),
      );
  }
  if (name === undefined) return [];
  return accessesOf(name, link).filter((used) =>
    holdersOf(used, isStatic(member), link).some((holder) => {
      if (!holder) return false;
      if (!isComputed(used)) return canReach(member, holder, link);
      const { from } = holder;
      return ancestorsOf(from, link).has(owner) || ancestorsOf(owner, link).has(from);
    }),
  );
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
  const from = specifierOf(module);
  const target = from && link({ text }, from);
  return target && declaredAs(target);
}

/** @noRailsEquivalent PERMANENT */
export function exportsOf(module: ts.Node, link: Link): string[] {
  const from = specifierOf(module);
  return from ? link.exported(from) : [];
}

function specifierOf(module: ts.Node): ts.Node | undefined {
  return ts.isCallExpression(module) ? module.arguments[0] : module;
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
      const isOwn = isInner && (hasThis(other) || ts.isModuleDeclaration(unit.root));
      return isUsed || isUp || isOwn ? [{ other, isUp }] : [];
    });
  });
});

function isMethod(member: ts.ClassElement): boolean {
  return functionOf(member) !== undefined && lastName(member) !== undefined;
}

const memberNames = bySource(({ sources }: Link) => {
  const classes = sources.flatMap(({ sourceFile }) => membersOf(sourceFile).classes);
  return new Set(classes.flatMap(({ members }) => members.map(lastName)));
});

type Access = readonly [name: string | undefined, holder: Holder | undefined];

const accessedIn = bySource((link: Link) =>
  memo((nodes: readonly ts.Node[]): Access[] =>
    nodes.flatMap((node) => {
      const name = isAccess(node) ? accessName(node) : lastName(node);
      const isUsed = isAccess(node) || (node.parent && isMemberName(node) && holderOf(node));
      const isKnown = name === undefined || memberNames(link).has(name);
      const holders = isUsed && isKnown ? holdersOf(node, false, link) : [];
      return holders.flatMap((holder) =>
        (holder || isNamed(node)) && (name !== undefined || isComputed(node))
          ? [[name, holder] as const]
          : [],
      );
    }),
  ),
);

function isStore({ root }: Unit): boolean {
  if (!ts.isVariableStatement(root)) return false;
  const { declarations } = root.declarationList;
  const isHolder = ({ initializer }: ts.VariableDeclaration): boolean => {
    const value = initializer && unwrapped(initializer);
    return !!value && /^(New|Object|Array|Call)/.test(ts.SyntaxKind[value.kind]);
  };
  return !/^const\b/.test(root.declarationList.getText()) || declarations.some(isHolder);
}

const reachedBy = bySource((link: Link) =>
  memo((unit: Unit) => {
    const statics = new Set<ts.Node>();
    const made = new Set<ClassNode>();
    const units: Unit[] = [];
    for (const name of unit.names) {
      const node = holderOf(name) ? name.parent : name;
      const { parent } = wrapping(node);
      const isNew = ts.isNewExpression(parent);
      for (const owner of classesNamed(node, link)) {
        for (const method of calledStatics(owner, name, link)) statics.add(method);
        if (isNew) made.add(owner);
        for (const { members } of isAccess(parent) ? [] : ancestorsOf(owner, link))
          for (const member of members)
            if (isStatic(member) !== isNew && !(isNew && isMethod(member))) statics.add(member);
      }
      const target = isImported(name) ? link(name) : undefined;
      const roots = target ? declarationsOf(target) : [];
      if (!roots.some(ts.isClassDeclaration)) units.push(...roots.flatMap(unitAt));
    }
    return { statics, made, units };
  }),
);

const callersOf = bySource((link: Link) =>
  memo(({ root, declared }: Unit): readonly Unit[] => {
    let member = root;
    while (member.parent && !isClass(member.parent)) member = member.parent;
    if (member.parent || isClass(root)) {
      const members = isClass(root) ? [...root.members] : [member as ts.ClassElement];
      const { Constructor } = ts.SyntaxKind;
      const called = members.filter((m) => functionOf(m) || m.kind === Constructor);
      return called.flatMap((m) => usersOfMember(m, link)).flatMap(unitAt);
    }
    return declared
      .flatMap(({ text, scope }) => {
        let [name, outer] = [text, scope];
        while (ts.isModuleBlock(outer)) {
          let { parent } = outer;
          while (ts.isModuleDeclaration(parent.parent)) ({ parent } = parent);
          name = lastName(parent)!;
          outer = scopeOf((parent as ts.ModuleDeclaration).name);
        }
        if (!ts.isSourceFile(outer)) return [];
        return usersOf({ sourceFile: outer.getSourceFile(), name }, link);
      })
      .flatMap(unitAt);
  }),
);

const nodesOf = bySource((_link: Link) => memo(nodesIn));

const sharersOf = bySource((link: Link) =>
  memo((method: ts.ClassElement): Unit[] => {
    if (!isStatic(method) || !functionOf(method)) return [];
    const statesIn = (member: ts.Node): string[] =>
      nodesOf(link)(member)
        .filter((node) => isAccess(node) && holdersOf(node, true, link).length > 0)
        .flatMap((node) => accessName(node) ?? []);
    const classes = [...ancestorsOf(method.parent as ClassNode, link)];
    const isState = (name: string): boolean =>
      nearest(classes, name, true).every((member) => !functionOf(member));
    const states = new Set(statesIn(method).filter(isState));
    const sharers = classes
      .flatMap(({ members }) => [...members])
      .filter((member) => {
        if (!isStatic(member) || member === method) return false;
        return functionOf(member)
          ? statesIn(member).some((name) => states.has(name))
          : states.has(lastName(member) ?? "");
      });
    return sharers
      .flatMap((member) => usersOfMember(member, link))
      .filter((used) => !classes.includes(memberAround(used)?.parent as ClassNode))
      .flatMap(unitAt);
  }),
);

const nodeIds = bySource((_node: ts.Node) => ({ id: 0 }));
let lastId = 0;

function idOf(node: ts.Node): number {
  const held = nodeIds(node);
  return (held.id ||= ++lastId);
}

const upOf = bySource((link: Link) =>
  memo((start: Unit): ReadonlySet<Unit> => {
    const up = new Set([start]);
    for (const unit of up) {
      for (const { other, isUp } of neighborsOf(unit.root.getSourceFile())(unit))
        if (isUp) up.add(other);
      for (const caller of callersOf(link)(unit)) up.add(caller);
    }
    return up;
  }),
);

type Whole = { start: Unit; linked: ReadonlySet<Unit>; nodes: ReadonlySet<ts.Node> };

const wholesIn = bySource((_link: Link): Whole[] => []);

function wholeOf(start: Unit, link: Link): ReadonlySet<ts.Node> {
  const up = upOf(link)(start);
  const held = [...up, ...unitsOf(start.root.getSourceFile())];
  const isWholeFor = (whole: Whole): boolean =>
    up.has(whole.start) && held.every((unit) => whole.linked.has(unit));
  const wholes = wholesIn(link);
  if (!wholes.some(isWholeFor)) importedBy(link)(true)([...up].at(-1)!);
  return wholes.find(isWholeFor)?.nodes ?? importedBy(link)(true)(start);
}

const importedBy = bySource((link: Link) => {
  const known = new Map<string, ReadonlySet<ts.Node>>();
  return memo((isWhole: boolean) => memo((start: Unit) => nodesFrom(start, link, isWhole, known)));
});

/** @noRailsEquivalent PERMANENT */
export function importedNodes(start: ts.Node, link: Link, isWhole: boolean): ReadonlySet<ts.Node> {
  const unit = unitAt(start)[0] ?? unitsOf(start.getSourceFile())[0];
  return isWhole ? wholeOf(unit, link) : importedBy(link)(false)(unit);
}

function nodesFrom(
  start: Unit,
  link: Link,
  isWhole: boolean,
  known: Map<string, ReadonlySet<ts.Node>>,
): ReadonlySet<ts.Node> {
  const statics = new Set<ts.Node>();
  const made = new Set<ClassNode>();
  const accesses = new Map<ClassNode | undefined, Map<string, Access>>();
  const pending: [ClassNode, Access][] = [];
  const inStatics = new Set<Unit>();
  const file = start.root.getSourceFile();
  const linked = new Set([start]);
  const done = new Set<Unit>();
  const callers = new Set([start]);
  const follow = (unit: Unit, isUp: boolean): void => {
    if (isUp && !callers.has(unit) && callers.add(unit)) {
      linked.delete(unit);
      done.delete(unit);
    }
    linked.add(unit);
  };
  const enter = (method: ts.Node): void => {
    if (statics.has(method) || !statics.add(method)) return;
    readAccesses(nodesOf(link)(method));
    for (const other of unitsOf(method.getSourceFile()))
      if (isWithin(other.root, method) && inStatics.add(other)) follow(other, false);
    for (const user of sharersOf(link)(method as ts.ClassElement)) follow(user, true);
  };
  const make = (cls: ClassNode): void => {
    if (made.has(cls) || !made.add(cls)) return;
    for (const from of [undefined, ...ancestorsOf(cls, link)])
      for (const access of accesses.get(from)?.values() ?? []) pending.push([cls, access]);
  };
  const readAccesses = (nodes: readonly ts.Node[]): void => {
    for (const access of accessedIn(link)(nodes)) {
      const [name, { from, isSuper } = {} as Partial<Holder>] = access;
      const known = accesses.get(from) ?? new Map<string, Access>();
      const key = `${isSuper}#${name}`;
      if (known.has(key)) continue;
      accesses.set(from, known.set(key, access));
      for (const cls of made)
        if (!from || ancestorsOf(cls, link).has(from)) pending.push([cls, access]);
      if (from) make(from);
    }
  };
  const enterCalled = (): void => {
    for (let next = pending.pop(); next; next = pending.pop()) {
      const [cls, [name, holder]] = next;
      const all = [...ancestorsOf(cls, link)];
      const classes = holder?.isSuper ? [...ancestorsOf(holder.from, link)].slice(1) : all;
      const names = name === undefined ? all.flatMap((c) => c.members.map(lastName)) : [name];
      for (const text of names) nearest(classes, text, false).forEach(enter);
    }
  };
  const reach = (unit: Unit): void => {
    if (done.has(unit)) return;
    done.add(unit);
    for (const { other, isUp } of neighborsOf(unit.root.getSourceFile())(unit)) {
      if (inStatics.has(unit) && ts.isClassDeclaration(other.root)) continue;
      follow(other, (callers.has(unit) && isUp) || (isWhole && isStore(other)));
    }
    for (const caller of callers.has(unit) ? callersOf(link)(unit) : []) follow(caller, true);
    const reached = reachedBy(link)(unit);
    if (isWhole) {
      readAccesses(unit.nodes);
      reached.made.forEach(make);
      reached.statics.forEach(enter);
      enterCalled();
    }
    for (const other of reached.units) follow(other, isWhole && isStore(other));
  };
  linked.forEach(reach);
  const own = isWhole ? unitsOf(file) : [];
  const isOwnReached = own.every((unit) => linked.has(unit));
  for (const unit of own) linked.add(unit);
  linked.forEach(reach);
  if (isWhole)
    for (const { parent } of statics) for (const unit of unitAt(parent)) linked.add(unit);
  const units = isWhole
    ? [...linked]
    : [...linked].filter(({ root }) => root.getSourceFile() !== file);
  const roots = [...units.map(({ root }) => root), ...statics];
  const id = roots.map(idOf).sort().join();
  if (!known.has(id))
    known.set(
      id,
      new Set([
        ...units.flatMap(({ nodes }) => nodes),
        ...[...statics].flatMap((node) => nodesOf(link)(node)),
      ]),
    );
  if (isWhole && isOwnReached) wholesIn(link).push({ start, linked, nodes: known.get(id)! });
  return known.get(id)!;
}
