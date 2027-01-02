import * as ts from "./ts-ast.js";
import { bySource } from "./by-source.js";
import { ITERATES, memo, returnsOf, writtenFrom } from "./value-flow.js";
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
  sourceOf(specifier: ts.Node): ts.SourceFile | undefined;
  declares(source: ts.Expression, name: string, targets: () => ts.Node[]): boolean;
}

/** @noRailsEquivalent PERMANENT */
export function isShadowed(name: ts.Identifier): boolean {
  const binding = bindingOf(name);
  return binding !== undefined && !ts.isSourceFile(scopeOf(binding));
}

/** @noRailsEquivalent PERMANENT */
export function classOf(name: ts.Identifier, link: Link): string | undefined {
  const linked = isShadowed(name) ? undefined : link(name);
  if (!linked || !declarationsOf(linked).some(ts.isClassDeclaration)) return undefined;
  return `${linked.sourceFile.fileName}#${linked.name}`;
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
        .filter((name) => !isAccess(wrapping(name).parent))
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

const ownNodes = bySource(({ statements }) =>
  statements.filter((s) => !ts.isImportDeclaration(s)).flatMap(nodesIn),
);

const bindingsOf = bySource((sourceFile) => {
  const bindings = new Map<string, { name: ts.Identifier; scope: ts.Node }[]>();
  for (const name of namesIn(ownNodes(sourceFile)).filter(isBinding)) {
    const named = bindings.get(name.text) ?? [];
    named.push({ name, scope: scopeOf(name) });
    bindings.set(name.text, named);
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

const writtenValues = bySource((link: Link) =>
  guarded(
    ({ value, path, at }: Assigned): ts.Node[] => {
      const taken = valuesIn(unwrapped(value as ts.Expression), link, new Map(), path);
      return taken.length > 0 || !at ? taken : [at];
    },
    () => [],
  ),
);

function valuesIn(
  node: ts.Node,
  link: Link,
  seen = new Map<ts.Node, ts.Node[]>(),
  path?: Assigned["path"],
): ts.Node[] {
  if (isWrapped(node)) {
    const { type } = node as Partial<ts.AsExpression>;
    return typed(type, valuesIn(node.expression, link, seen), link);
  }
  const known = seen.get(node);
  if (known) return known;
  seen.set(node, []);
  const values = [...new Set(valuesRead(node, link, seen, path))];
  seen.set(node, values);
  return values;
}

function valuesRead(
  node: ts.Node,
  link: Link,
  seen: Map<ts.Node, ts.Node[]>,
  path?: Assigned["path"],
): ts.Node[] {
  const through = (nodes: readonly ts.Node[]): ts.Node[] =>
    nodes.flatMap((n) => valuesIn(n, link, seen));
  const opened = (items: readonly ts.Node[]): ts.Node[] =>
    items.flatMap((item) => (isSpread(item) ? itemsIn([item]) : through([item])));
  const listed = (list: ts.Node, items: ts.Node[]): ts.Node[] => {
    const type = listType(list, link);
    const read = items.filter((item) => !isUnread(item, link));
    if (read.length === items.length || !isOfClasses(type, link)) return items;
    return [...typesIn(itemType(type, link), link), ...read];
  };
  const itemsIn = (holders: readonly ts.Node[], at?: number): ts.Node[] =>
    holders.flatMap((held): ts.Node[] => {
      if (ts.isTypeReferenceNode(held)) return itemOf(held, link);
      if (isSpread(held)) return itemsIn(through([held.expression]));
      const made = ts.isNewExpression(held) ? held.expression.getText() : "";
      const isKnown = COLLECTION.test(made);
      const isList = isKnown || ts.isArrayLiteralExpression(held);
      if (!isList && isUnread(held, link)) return itemOf(held, link);
      const added = isKnown ? opened(itemsAdded(held, link)) : [];
      if (ts.isNewExpression(held) && isKnown) {
        const given = itemsIn(through(held.arguments ?? []));
        return listed(held, [...(made.endsWith("Map") ? itemsIn(given, 1) : given), ...added]);
      }
      if (!ts.isArrayLiteralExpression(held)) return [];
      const { elements } = held;
      const isWhole = at === undefined || elements.some(isSpread);
      const items = isWhole ? elements : elements.slice(at, at + 1);
      return listed(held, opened([...items, ...itemsAdded(held, link)]));
    });
  const passedBack = (param: ts.Node): ts.Node[] => {
    const { holder, isItem } = passerOf(param) ?? {};
    if (!holder) return [];
    return isItem ? itemsIn(through([holder])) : through([holder]);
  };
  const returned = (functions: readonly ts.Node[]): ts.Node[] =>
    functions.flatMap((fn) => {
      const { type } = fn as ts.FunctionDeclaration;
      const returns = returnsOf(fn as ts.FunctionDeclaration).filter((value) => value !== type);
      return returns.length > 0 ? typed(type, through(returns), link) : through(type ? [type] : []);
    });
  const takenBy = (element: ts.BindingElement): ts.Node[] => {
    const { propertyName, name, initializer, dotDotDotToken } = element;
    const pattern = element.parent as ts.BindingPattern;
    const holders = heldIn(pattern.parent);
    const at = [...pattern.elements].findIndex((own) => own === element);
    const isList = pattern.kind === ts.SyntaxKind.ArrayBindingPattern;
    if (dotDotDotToken) return isList ? holders : [element];
    const taken = isList
      ? itemsIn(holders, at)
      : membersIn(holders, lastName(propertyName ?? name));
    const held = [...taken, ...through(initializer ? [initializer] : [])];
    return held.length > 0 ? held : [element];
  };
  const heldIn = (declaration: ts.Node, assigned: readonly ts.Node[] = []): ts.Node[] => {
    const { name, initializer, type } = declaration as Partial<ts.VariableDeclaration>;
    const kind = ts.SyntaxKind[declaration.kind];
    if (kind === "BindingElement") return takenBy(declaration as ts.BindingElement);
    if (kind === "ShorthandPropertyAssignment") return [...through([name!]), ...assigned];
    if (kind === "GetAccessor") return returned([declaration]);
    if (!/^(Var|Param|Property[DA])/.test(kind)) return [declaration, ...assigned];
    const written = name && ts.isIdentifier(name) && isBinding(name) ? assignmentsTo(name) : [];
    const loop = declaration.parent.parent as Partial<ts.ForOfStatement> | undefined;
    const isLooped = loop?.kind === ts.SyntaxKind.ForOfStatement && !initializer;
    const items = isLooped ? itemsIn(through([loop.expression!])) : [];
    const types = typesIn(type, link);
    const isParameter = declaration.kind === ts.SyntaxKind.Parameter;
    if (isParameter && isFunction(declaration.parent)) items.push(...passedBack(declaration));
    const isTyped = types.length > 0 && !types.some((own) => isUnread(own, link));
    const isPassed = isParameter && items.length === 0 && !isTyped;
    const passed = isPassed ? passedTo(declaration as ts.ParameterDeclaration, link) : undefined;
    const values = [...(initializer ? [initializer] : []), ...written.map(({ value }) => value)];
    const isOpen = (isPassed && !passed) || written.some((w) => w.taken);
    const made = [...through([...values, ...(passed ?? [])]), ...assigned, ...items];
    const held = isOpen ? [...types, ...made] : typed(type, made, link);
    return isOpen || held.length === 0 ? [...held, declaration] : held;
  };
  const assignedTo = (
    key: string | undefined,
    isSame: (holder: ts.Expression | undefined) => boolean,
  ): ts.Node[] => {
    const assigned = membersAssigned(link)(key ?? "").filter(({ holder }) => isSame(holder));
    return assigned.flatMap((write) =>
      write.path.length > 0 ? writtenValues(link)(write) : through([write.value]),
    );
  };
  const membersIn = (holders: readonly ts.Node[], key: string | undefined): ts.Node[] =>
    holders.flatMap((held): ts.Node[] => {
      if (ts.isModuleDeclaration(held)) {
        const names = namesIn(nodesIn(held)).filter(isBinding);
        const isOwn = (n: ts.Identifier): boolean => scopeOf(n).parent === held && n.text === key;
        return names.filter(isOwn).flatMap(({ parent }) => heldIn(parent));
      }
      if (ts.isObjectLiteralExpression(held)) {
        const assigned = assignedTo(key, (holder) => mayHold(holder, held, undefined, link));
        const isOwn = (property: ts.Node): boolean => lastName(property) === key;
        const last = held.properties.map(isOwn).lastIndexOf(true);
        const spread = held.properties.slice(last + 1).flatMap((property) => {
          const { expression } = property as Partial<ts.SpreadAssignment>;
          return property.kind === ts.SyntaxKind.SpreadAssignment ? [expression!] : [];
        });
        const own = held.properties.filter(isOwn).flatMap((property) => heldIn(property));
        return [...own, ...assigned, ...membersIn(through(spread), key)];
      }
      const { classes, isStaticHeld } = classesHeld(held, link);
      if (classes.length === 0 && isUnread(held, link)) return itemOf(held, link);
      const isExact = ts.isNewExpression(held) || isClass(held);
      return classes.flatMap((from) => {
        const all = [...ancestorsOf(from, link)];
        const members = fieldsNamed(all, key, isStaticHeld);
        const heirs = isExact || key === undefined ? [] : heirsOf(link)(from).slice(1);
        for (const heir of heirs.filter(isUsed(link))) {
          const path = [...ancestorsOf(heir, link)].filter((cls) => !all.includes(cls));
          members.push(...fieldsNamed(path, key, isStaticHeld));
        }
        const assigned = assignedTo(key, (holder) => mayHold(holder, from, isStaticHeld, link));
        return members.length > 0
          ? [...new Set(members)].flatMap((member) => heldIn(member, assigned))
          : assigned;
      });
    });
  if (path)
    return path.reduce(
      (held, step) =>
        typeof step === "string" ? membersIn(held, step) : itemsIn(held, step ?? undefined),
      valuesOf(link)(node),
    );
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
    const isItem = /^\d*$/.test(key ?? "");
    const items = isItem ? itemsIn(holders, key ? Number(key) : undefined) : [];
    if (items.length > 0) return items;
    const members = membersIn(holders, key);
    return members.length > 0 ? members : [node];
  }
  if (node.kind === ts.SyntaxKind.AwaitExpression)
    return through([(node as ts.AwaitExpression).expression]);
  if (ts.isCallExpression(node)) {
    const callee = unwrapped(node.expression);
    if (/^Promise\.(resolve|all)$/.test(callee.getText())) return through(node.arguments);
    const functions = valuesIn(callee, link, new Map(seen)).filter(isFunction);
    if (functions.length > 0) return returned(functions);
    const isItem = TAKES_ITEM.test(accessName(callee) ?? "");
    if (!isItem && !KEEPS_ITEMS.test(accessName(callee) ?? "")) return [node];
    const holders = through([(callee as ts.PropertyAccessExpression).expression]);
    const taken = isItem ? itemsIn(holders) : holders;
    return taken.length > 0 ? taken : [node];
  }
  const { whenTrue, whenFalse } = node as Partial<ts.ConditionalExpression>;
  if (whenTrue && whenFalse) return through([whenTrue, whenFalse]);
  if (ts.isBinaryExpression(node) && /^(=|(\?\?|\|\||&&)=?)$/.test(node.operatorToken.getText()))
    return through([node.left, node.right]);
  return [node];
}

const COLLECTION = /^(Weak)?(Map|Set)$/;
const TAKES_ITEM = /^(at|get|pop|shift|find|findLast)$/;
const KEEPS_ITEMS = /^(filter|slice|concat|reverse|sort|to(Reversed|Sorted)|values|catch|finally)$/;
const ADDS_ITEM = ["push", "unshift", "add", "set", "splice", "fill"];

const itemsWritten = bySource(({ sources }: Link) =>
  sources
    .filter(({ text }) => /\][^=;]*=/.test(text))
    .flatMap(({ sourceFile }) => ownNodes(sourceFile))
    .flatMap((node): Assigned[] => {
      if (!isAccess(node) || ts.isPropertyAccessExpression(node)) return [];
      if (!/^\d*$/.test(accessName(node) ?? "")) return [];
      return writtenAt(node, heldAt(node)!);
    }),
);

function isSpread(node: ts.Node): node is ts.SpreadElement {
  return node.kind === ts.SyntaxKind.SpreadElement;
}

function itemsAdded(list: ts.Node, link: Link): ts.Node[] {
  const written = itemsWritten(link).filter(
    ({ holder }) => holder && valuesOf(link)(holder).includes(list),
  );
  const added = ADDS_ITEM.flatMap((name) => accessesOf(name, link)).flatMap((used) => {
    const callee = isAccess(used) ? used : used.parent;
    const { parent: call } = wrapping(callee);
    if (!isAccess(callee) || !ts.isCallExpression(call)) return [];
    if (!valuesOf(link)(callee.expression).includes(list)) return [];
    const isKept = accessName(callee) !== "splice" || call.arguments.slice(0, 2).some(isSpread);
    return call.arguments.slice(isKept ? 0 : 2);
  });
  const values = written.flatMap((write) =>
    write.path.length > 0 ? writtenValues(link)(write) : [write.value],
  );
  const isItself = (item: ts.Node): boolean =>
    isSpread(item) && valuesOf(link)(item.expression).every((value) => value === list);
  return [...values, ...added].filter((item) => !isItself(item));
}

function passedTo(param: ts.ParameterDeclaration, link: Link): ts.Node[] | undefined {
  const fn = param.parent as ts.FunctionDeclaration;
  const at = fn.parameters.filter(({ name }) => lastName(name) !== "this").indexOf(param);
  const calls = param.dotDotDotToken ? undefined : callsPassing(link)(fn);
  if (!calls?.length || calls.some((args) => args.slice(0, at + 1).some(isSpread)))
    return undefined;
  return calls.flatMap((args) => args[at] ?? []);
}

type Passed = readonly (readonly ts.Node[])[];

const callsPassing = bySource((link: Link) =>
  guarded(
    (fn: ts.Node): Passed | undefined => {
      const { parent } = wrapping(fn);
      const member = isClass(fn.parent) ? fn : parent;
      if (fn.kind === ts.SyntaxKind.Constructor) return callsMaking(fn.parent as ClassNode, link);
      if (member.parent && isClass(member.parent)) {
        const name = lastName(member);
        if (name === undefined || fn.kind === ts.SyntaxKind.SetAccessor) return undefined;
        if (isOpen(link)(member.parent)) return undefined;
        return callsIn(
          accessesOf(name, link)
            .filter((used) => mayHold(heldAt(used), member.parent, isStatic(member), link))
            .map((used) => (isAccess(used) ? used : used.parent)),
        );
      }
      const isConst = /^const\b/.test(parent?.parent?.getText() ?? "");
      const { name } = (isConst ? parent : fn) as Partial<ts.FunctionDeclaration>;
      if (!name || !isBinding(name) || isShared(name, link)) return undefined;
      return callsIn(usesOf(name, link));
    },
    () => undefined,
  ),
);

const NAMES_ONLY = /^(Type|ExportS|ImportS|ExpressionW)/;

function callsIn(uses: readonly ts.Node[]): Passed | undefined {
  const calls = uses
    .filter((used) => !NAMES_ONLY.test(ts.SyntaxKind[used.parent.kind]))
    .map((used) => {
      const { parent: call } = wrapping(used);
      const { expression, arguments: args = [] } = call as Partial<ts.NewExpression>;
      const isCall = ts.isCallExpression(call) || ts.isNewExpression(call);
      return isCall && unwrapped(expression!) === used ? args : undefined;
    });
  return calls.every((args) => args !== undefined) ? calls : undefined;
}

function callsMaking(cls: ClassNode, link: Link): Passed | undefined {
  const hasOwn = ({ members }: ClassNode): boolean =>
    members.some(({ kind }) => kind === ts.SyntaxKind.Constructor);
  const calls = heirsOf(link)(cls).map((heir): Passed | undefined => {
    const ancestors = [...ancestorsOf(heir, link)];
    const isMadeWith = ancestors.find(hasOwn) === cls;
    if (!isMadeWith && ancestors.slice(1).find(hasOwn) !== cls) return [];
    if (!isMadeWith) {
      const supers = nodesIn(heir).filter(({ kind }) => kind === ts.SyntaxKind.SuperKeyword);
      return callsIn(supers.filter(({ parent }) => !isAccess(parent)));
    }
    const isSelfMade = [...ancestors, ...heirsOf(link)(heir)].some((own) =>
      /\bnew (this|self)\b|\bnew\.target\b|\bthis\.constructor\b/.test(own.getText()),
    );
    const { name } = heir;
    if (!name || isSelfMade || isShared(name, link) || isLoadedByName(link)(heir)) return undefined;
    const isStaticUse = ({ parent }: ts.Node): boolean =>
      isAccess(parent) && !/^(constructor|prototype)?$/.test(accessName(parent) ?? "");
    return callsIn(usesOf(name, link).filter((used) => !isStaticUse(used)));
  });
  return calls.every((args) => args !== undefined) ? calls.flat() : undefined;
}

function heldAt(used: ts.Node): ts.Expression | undefined {
  return isAccess(used) ? used.expression : holderOf(used);
}

function mayHold(
  holder: ts.Expression | undefined,
  held: ts.Node,
  isStaticHeld: boolean | undefined,
  link: Link,
): boolean {
  const values = holder ? valuesOf(link)(holder) : [];
  return (
    values.length === 0 ||
    values.some((value) => {
      if (value === held) return true;
      const around = isSelf(value) ? memberAround(value) : undefined;
      const own = around && isStatic(around) ? around.parent : value;
      const classes = isClass(own) ? [own] : instanceClasses([value], link);
      if (classes.length === 0) return ts.isIdentifier(value) || isUnread(value, link);
      return (
        isStaticHeld === isClass(own) &&
        classes.some((cls) => isRelated(cls, held as ClassNode, link))
      );
    })
  );
}

function isRelated(a: ClassNode, b: ClassNode, link: Link): boolean {
  return ancestorsOf(a, link).has(b) || ancestorsOf(b, link).has(a);
}

interface Assigned {
  holder: ts.Expression | undefined;
  value: ts.Node;
  path: readonly (string | number | null)[];
  at?: ts.Node;
}

function pathTo(target: ts.Node): Assigned["path"] | undefined {
  const path: (string | number | null)[] = [];
  for (let node = target; ; node = node.parent) {
    const { parent } = node;
    const kind = ts.SyntaxKind[parent.kind];
    if (ts.isBinaryExpression(parent)) return writtenFrom(parent) ? undefined : path;
    if (kind === "ForOfStatement") return [null, ...path];
    if (kind === "SpreadElement" || kind === "SpreadAssignment") return undefined;
    if (ts.isArrayLiteralExpression(parent))
      path.unshift([...parent.elements].indexOf(node as ts.Expression));
    if (/^(Shorthand)?PropertyA/.test(kind)) path.unshift(lastName(parent) ?? null);
  }
}

function writtenAt(access: ts.Node, holder: ts.Expression): Assigned[] {
  const written = writtenFrom(access);
  if (!written) return [];
  const path = pathTo(access);
  return [{ holder, value: path ? written.value : access, path: path ?? [], at: access }];
}

const membersAssigned = bySource((link: Link) =>
  memo((name: string): Assigned[] => {
    const assigned = accessesOf(name, link).flatMap((node): Assigned[] => {
      const holder = heldAt(node);
      return holder ? writtenAt(isAccess(node) ? node : node.parent, holder) : [];
    });
    const called = assignsIn(link).flatMap((call): Assigned[] => {
      const [holder, ...sources] = call.arguments;
      const [key] = sources;
      const isOther = (own: ts.Node): boolean => ![name, undefined].includes(lastName(own));
      const callee = call.expression.getText();
      if (callee === "Object.assign")
        return sources
          .filter((source) => !shapeOf(source, link)?.every(isOther))
          .map((value) => ({ holder, value, path: [name] }));
      if (callee === "Object.defineProperties")
        return shapeOf(key, link)?.every(isOther)
          ? []
          : [{ holder, value: key, path: [name, "value"], at: call }];
      if (ts.isStringLiteral(key) && key.text !== name) return [];
      const path = callee === "Reflect.set" ? [] : ["value"];
      return [{ holder, value: sources[1] ?? call, path, at: call }];
    });
    return [...assigned, ...called];
  }),
);

function shapeOf(source: ts.Node, link: Link): readonly ts.Node[] | undefined {
  if (ts.isObjectLiteralExpression(source)) return source.properties;
  const name = ts.isIdentifier(source) ? bindingOf(source) : undefined;
  const isRead = (use: ts.Node): boolean => {
    const at = wrapping(use);
    if (isAccess(at.parent)) return !writtenFrom(at.parent);
    const { expression, arguments: args } = at.parent as Partial<ts.CallExpression>;
    return ASSIGNS.test(expression?.getText() ?? "") && args?.[0] !== at;
  };
  if (!name || !usesOf(name, link).every(isRead)) return undefined;
  const { type, initializer, parent } = name.parent as ts.VariableDeclaration;
  if (initializer && /^const\b/.test(parent.getText()))
    return shapeOf(unwrapped(initializer), link);
  const { members } = (type ?? {}) as Partial<ts.TypeLiteralNode>;
  if (type?.kind !== ts.SyntaxKind.TypeLiteral || !members?.length) return undefined;
  const isParameter = name.parent.kind === ts.SyntaxKind.Parameter;
  const passed = isParameter ? passedTo(name.parent as ts.ParameterDeclaration, link) : undefined;
  const held = (passed ?? []).flatMap(valuesOf(link)).filter(ts.isObjectLiteralExpression);
  return [...members, ...held.flatMap(({ properties }) => [...properties])];
}

const ASSIGNS = /^(Object\.(assign|definePropert(y|ies))|Reflect\.(set|defineProperty))$/;

const assignsIn = bySource(({ sources }: Link) =>
  sources
    .filter(({ text }) => /\b(Object|Reflect)\.(assign|define|set)/.test(text))
    .flatMap(({ sourceFile }) => ownNodes(sourceFile).filter(ts.isCallExpression))
    .filter(({ expression }) => ASSIGNS.test(expression.getText())),
);

/** @noRailsEquivalent PERMANENT */
export function assignsTo(setter: ts.Node, link: Link): ts.Node[] {
  const name = lastName(setter) ?? "";
  const calls = assignsIn(link).filter((call) => {
    const key = call.arguments[1];
    return !(key && ts.isStringLiteral(key)) || key.text === name;
  });
  return calls.flatMap(({ arguments: [holder, ...sources] }) => {
    const isRead = sources.every((source) => shapeOf(source, link));
    return isRead || !mayHold(holder, setter.parent, isStatic(setter), link) ? [] : sources;
  });
}

function isReplaced(value: ts.Node): boolean {
  if (ts.isCallExpression(value)) return ASSIGNS.test(value.expression.getText());
  return isAccess(value) && writtenFrom(value) !== undefined;
}

function propertiesIn(cls: ClassNode, name: string | undefined): ts.Node[] {
  return cls.members
    .filter(({ kind }) => kind === ts.SyntaxKind.Constructor)
    .flatMap((member) => [...(member as ts.ConstructorDeclaration).parameters])
    .filter(({ modifiers, name: own }) => modifiers?.length && lastName(own) === name);
}

function fieldsNamed(
  classes: readonly ClassNode[],
  name: string | undefined,
  isStaticMember: boolean,
): ts.Node[] {
  for (const cls of classes) {
    const own = nearest([cls], name, isStaticMember);
    const fields = isStaticMember ? own : [...own, ...propertiesIn(cls, name)];
    if (fields.length > 0) return [...fields];
  }
  return [];
}

function typesIn(type: ts.Node | undefined, link: Link): ts.TypeReferenceNode[] {
  const references: ts.TypeReferenceNode[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isTypeReferenceNode(node)) references.push(...(expanded(node, link) ?? [node]));
    else node.forEachChild(visit);
  };
  if (type) visit(type);
  return references;
}

type Expanded = ts.TypeReferenceNode[] | undefined;

function expanded(
  type: ts.Node,
  link: Link,
  given: ReadonlyMap<string, Expanded> = new Map(),
  around: readonly ts.Node[] = [],
): Expanded {
  const kind = ts.SyntaxKind[type.kind];
  const expand = (own: ts.Node): Expanded => expanded(own, link, given, around);
  const expandAll = (types: readonly ts.Node[]): Expanded => {
    const members = types.map(expand);
    return members.every((own) => own !== undefined) ? members.flat() : undefined;
  };
  const { types, elements, elementType } = type as Partial<ts.UnionTypeNode> &
    Partial<ts.TupleTypeNode> &
    Partial<ts.ArrayTypeNode>;
  const { operator } = type as Partial<ts.TypeOperatorNode>;
  const isReadonly = kind === "TypeOperator" && operator === ts.SyntaxKind.ReadonlyKeyword;
  if (kind === "ParenthesizedType" || isReadonly)
    return expand((type as ts.ParenthesizedTypeNode).type);
  if (kind === "UnionType") return expandAll(types!);
  if (kind === "ArrayType") return expand(elementType!);
  if (kind === "TupleType") return expandAll(elements!);
  if (PRIMITIVE_TYPE.test(kind)) return [];
  if (!ts.isTypeReferenceNode(type)) return undefined;
  const { typeName, typeArguments = [] } = type;
  if (given.has(typeName.getText())) return given.get(typeName.getText());
  const taken = [...typeArguments].map(expand);
  const alias = typeNamed(typeName, link) as Partial<ts.TypeAliasDeclaration> | undefined;
  if (alias?.type) {
    if (around.includes(alias.type)) return undefined;
    const names = [...(alias.typeParameters ?? [])].map(({ name }) => name.text);
    const passed = new Map(names.map((name, i) => [name, taken[i]]));
    return expanded(alias.type, link, passed, [...around, alias.type]);
  }
  const isGiven = (own: ts.TypeReferenceNode): boolean => given.has(own.typeName.getText());
  const nested = taken.flatMap((own, i) => {
    const written = nodesIn(typeArguments[i]).filter(ts.isTypeReferenceNode);
    return own ?? written.filter((reference) => !isGiven(reference));
  });
  const isFilled = nodesIn(type).some((own) => ts.isTypeReferenceNode(own) && isGiven(own));
  const isOfClass = nested.some((own) => classesNamed(own.typeName, link).length > 0);
  return isFilled && isOfClass && !isCollectionType(type) ? nested : [type, ...nested];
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

function classesMade(expression: ts.Node, link: Link): ClassNode[] {
  return valuesOf(link)(expression).flatMap((value) => {
    const around = isSelf(value) ? memberAround(value) : undefined;
    const cls = around && isStatic(around) ? around.parent : value;
    return isClass(cls) ? [cls] : [];
  });
}

function isMadeBySelf({ expression }: ts.NewExpression, link: Link): boolean {
  return valuesOf(link)(expression).some(isSelf);
}

function instanceClasses(values: readonly ts.Node[], link: Link): ClassNode[] {
  return values.flatMap((value) => {
    if (ts.isNewExpression(value)) return classesMade(value.expression, link);
    if (isSelf(value)) {
      const around = memberAround(value);
      return around && !isStatic(around) ? [around.parent as ClassNode] : [];
    }
    const types = /Type/.test(ts.SyntaxKind[value.kind]) ? typesIn(value, link) : [];
    return types.flatMap(({ typeName }) => classesNamed(typeName, link));
  });
}

const NEVER_MADE =
  /^(Array|Num|BigInt|String|Regular|Template|NoSub|True|False|Null|Void|TypeOf|Prefix|Postfix|Function|Method|Arrow|Class|Module|(First|Last)(Literal|Template))/;

function isUnread(value: ts.Node, link: Link): boolean {
  if (ts.isNewExpression(value))
    return (
      !isBuiltIn(value.expression, COLLECTION) &&
      !valuesOf(link)(value.expression).every((v) => isClass(v) || isSelf(v))
    );
  if (isSelf(value)) return memberAround(value) === undefined;
  if (ts.isObjectLiteralExpression(value))
    return value.properties.some((property) => {
      if (property.kind !== ts.SyntaxKind.SpreadAssignment) return false;
      const values = valuesOf(link)(property.expression);
      return values.some((v) => !ts.isObjectLiteralExpression(v) || isUnread(v, link));
    });
  if (ts.isIdentifier(value) && value.text === "undefined") return false;
  if (instanceClasses([value], link).length > 0) return false;
  return !NEVER_MADE.test(ts.SyntaxKind[value.kind]);
}

function typed(type: ts.Node | undefined, values: ts.Node[], link: Link): ts.Node[] {
  const types = typesIn(type, link);
  const read = values.filter((value) => !isUnread(value, link));
  if (read.length === values.length && !read.every(isNullish))
    return [...types.filter((own) => instanceClasses([own], link).length > 0), ...values];
  return [...types, ...(instanceClasses(types, link).length > 0 ? read : values)];
}

function isNullish(value: ts.Node): boolean {
  return /^(null|undefined|void\b.*)$/.test(value.getText());
}

function classesHeld(held: ts.Node, link: Link): { classes: ClassNode[]; isStaticHeld: boolean } {
  const around = isSelf(held) ? memberAround(held) : undefined;
  const isStaticHeld = around ? isStatic(around) : isClass(held);
  const cls = (around?.parent ?? held) as ClassNode;
  return { classes: isStaticHeld ? [cls] : instanceClasses([held], link), isStaticHeld };
}

function passerOf(param: ts.Node): { holder: ts.Expression; isItem: boolean } | undefined {
  const fn = param.parent as ts.FunctionExpression;
  const { parent: call } = wrapping(fn);
  const callee = ts.isCallExpression(call) ? unwrapped(call.expression) : undefined;
  if (!callee || callee === fn || !isAccess(callee)) return undefined;
  const at = [...fn.parameters].findIndex((own) => own === param);
  const name = accessName(callee) ?? "";
  const holder = callee.expression;
  if (name === "then") return at === 0 ? { holder, isItem: false } : undefined;
  const isItem = name === "sort" ? at < 2 : at === (/^reduce/.test(name) ? 1 : 0);
  return isItem && ITERATES.test(name) ? { holder, isItem } : undefined;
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

/** @noRailsEquivalent PERMANENT */
export function ancestorsOf(cls: ClassNode, link: Link): ReadonlySet<ClassNode> {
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

const LOADED =
  /\/app\/(controller|job|mailer|channel|mailboxe)s\/|(Controller|Job|Mailer|Channel|Mailbox)$/;

const extendsImported = bySource((link: Link) =>
  memo((cls: ClassNode): boolean => {
    const clause = cls.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword);
    const { expression } = (clause?.types[0] ?? {}) as Partial<ts.ExpressionWithTypeArguments>;
    const names = expression ? namesIn(nodesIn(expression)) : [];
    return names.some((name) => isImported(name) && link(name) === undefined);
  }),
);

function hasImportedBase(cls: ClassNode, link: Link): boolean {
  return [...ancestorsOf(cls, link)].some(extendsImported(link));
}

const isLoadedByName = bySource((link: Link) =>
  memo((cls: ClassNode): boolean => {
    const { name, modifiers } = cls;
    const isExported =
      modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword) ||
      (name && exportedNames(cls.getSourceFile()).has(name.text));
    if (!isExported) return false;
    const { fileName } = cls.getSourceFile();
    return LOADED.test(`${fileName}#${name?.text}`) || hasImportedBase(cls, link);
  }),
);

const exportedNames = bySource(({ statements }) => {
  const clauses = statements
    .filter(ts.isExportDeclaration)
    .flatMap(({ exportClause }) => (exportClause as Partial<ts.NamedExports>)?.elements ?? [])
    .map(({ propertyName, name }) => (propertyName ?? name).text);
  const defaults = statements.filter(ts.isExportAssignment).map(({ expression }) => expression);
  return new Set([...clauses, ...defaults.filter(ts.isIdentifier).map(({ text }) => text)]);
});

const isUsed = bySource((link: Link) =>
  memo((cls: ClassNode): boolean => {
    const { name, members } = cls;
    if (isLoadedByName(link)(cls)) return true;
    const statics = members.filter((m) => isStatic(m) || /Static/.test(ts.SyntaxKind[m.kind]));
    if (isDecorated(cls) || statics.some((member) => nodesIn(member).some(isSelf))) return true;
    if (!name || !ts.isSourceFile(scopeOf(name))) return true;
    const sourceFile = name.getSourceFile();
    const own = unitsOf(sourceFile).flatMap(({ names }) => names);
    const isOwn = (n: ts.Identifier): boolean => n !== name && bindingOf(n) === name;
    return [...own.filter(isOwn), ...usersOf({ sourceFile, name: name.text }, link)].some(
      ({ parent }) => !/^(Import|Export)S|^TypeRef/.test(ts.SyntaxKind[parent.kind]),
    );
  }),
);

const heldBy = bySource((link: Link) =>
  [false, true].map((isStaticMember) =>
    memo((used: ts.Node) => holdersIn(used, isStaticMember, link)),
  ),
);

function holdersOf(used: ts.Node, isStaticMember: boolean, link: Link): (Holder | undefined)[] {
  return heldBy(link)[+isStaticMember](used);
}

function holdersIn(used: ts.Node, isStaticMember: boolean, link: Link): (Holder | undefined)[] {
  const access = isAccess(used) ? used : used.parent;
  const holder = isAccess(access) ? access.expression : holderOf(used);
  if (!holder) return isStaticMember ? [] : [undefined];
  const values = valuesOf(link)(holder);
  const isSuper = holder.kind === ts.SyntaxKind.SuperKeyword;
  const around = values.filter(isSelf).map(memberAround);
  const own = around.flatMap((m) => (m && isStatic(m) ? [m.parent as ClassNode] : []));
  if (isStaticMember) return [...own, ...values.filter(isClass)].map((from) => ({ from, isSuper }));
  const named = values.flatMap((value) => {
    const isMade = ts.isNewExpression(value) && !isMadeBySelf(value, link);
    return instanceClasses([value], link).map((from) => ({ from, isSuper, isMade }));
  });
  return values.some((v) => isUnread(v, link)) ? [...named, undefined] : named;
}

/** @noRailsEquivalent PERMANENT */
export const heirsOf = bySource((link: Link) =>
  memo((owner: ClassNode): ClassNode[] => {
    const files = link.sources.filter(({ text }) => /\bextends\b/.test(text));
    const classes = files.flatMap((file) => membersOf(file.sourceFile).classes);
    return [owner, ...classes.filter((cls) => cls !== owner && ancestorsOf(cls, link).has(owner))];
  }),
);

function canReach(member: ts.ClassElement, holder: Holder, link: Link): boolean {
  if (!isRelated(holder.from, member.parent as ClassNode, link)) return false;
  const isHeir = (cls: ClassNode): boolean => isStatic(member) || isUsed(link)(cls);
  const heirs = holder.isMade ? [] : heirsOf(link)(member.parent as ClassNode).filter(isHeir);
  return [holder.from, ...heirs].some((cls) => isReached(member, holder, cls, link));
}

function isReached(member: ts.ClassElement, holder: Holder, cls: ClassNode, link: Link): boolean {
  const { from, isSuper } = holder;
  const ancestors = ancestorsOf(cls, link);
  if (!ancestors.has(member.parent as ClassNode) || !ancestors.has(from)) return false;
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

/** @noRailsEquivalent PERMANENT */
export const isRunBy = bySource((link: Link) =>
  memo((call: ts.Node) =>
    memo((member: ts.ClassElement): boolean => {
      if (!isMethod(member)) return true;
      const callee = ts.isCallExpression(call) ? unwrapped(call.expression) : call;
      const isSuperCall = callee !== call && callee.kind === ts.SyntaxKind.SuperKeyword;
      const around = isSuperCall ? memberAround(call) : undefined;
      const made = ts.isNewExpression(call) ? classesMade(call.expression, link) : undefined;
      const classes = around ? [around.parent as ClassNode] : made;
      const holders =
        classes?.map((from): Holder => ({ from, isSuper: false })) ?? receiversOf(callee, link);
      if (holders.includes(undefined)) return true;
      return holders.length === 0 || holders.some((h) => isRunOn(h!.from, member, link));
    }),
  ),
);

function receiversOf(used: ts.Node, link: Link): (Holder | undefined)[] {
  return [true, false].flatMap((isStaticMember) => holdersOf(used, isStaticMember, link));
}

/** @noRailsEquivalent PERMANENT */
export function isRunOn(cls: ClassNode, member: ts.ClassElement, link: Link): boolean {
  const ancestors = ancestorsOf(member.parent as ClassNode, link);
  const isAkin = [...ancestorsOf(cls, link)].some((ancestor) => ancestors.has(ancestor));
  if (!isMethod(member) || !isAkin) return true;
  if (!isRun(link)(member)) return false;
  if (RUN_BY_LANGUAGE.test(lastName(member)!)) return true;
  const classes = heirsOf(link)(cls).filter((heir) => heir === cls || isUsed(link)(heir));
  return classes.some((from) => {
    if (isOpen(link)(from)) return true;
    const own = { from, isSuper: false };
    const { calls, supers } = callsTo(link)(member);
    return (isReached(member, own, from, link) ? calls : supers).some((holder) =>
      isReached(member, { ...own, ...holder }, from, link),
    );
  });
}

const RUN_BY_LANGUAGE = /^(toString|toLocaleString|valueOf|toJSON|then|inspect)$/;

const callsTo = bySource((link: Link) =>
  memo((member: ts.ClassElement) => {
    const calls = accessesOf(lastName(member)!, link)
      .filter((used) => memberAround(used) !== member)
      .flatMap((used) => receiversOf(used, link).filter((holder) => holder || isNamed(used)));
    return { calls, supers: calls.filter((holder) => holder?.isSuper) };
  }),
);

/** @noRailsEquivalent PERMANENT */
export const isRun = bySource((link: Link) =>
  memo((member: ts.ClassElement): boolean => {
    if (!isMethod(member) || RUN_BY_LANGUAGE.test(lastName(member)!)) return true;
    const heirs = heirsOf(link)(member.parent as ClassNode);
    if (heirs.some(isOpen(link))) return true;
    return callsTo(link)(member).calls.some((holder) => !holder || canReach(member, holder, link));
  }),
);

function isDecorated(cls: ts.Node): boolean {
  return nodesIn(cls).some(({ kind }) => kind === ts.SyntaxKind.Decorator);
}

const isOpen = bySource((link: Link) =>
  memo((cls: ClassNode): boolean => {
    if (isLoadedByName(link)(cls) || hasImportedBase(cls, link)) return true;
    return (
      [...ancestorsOf(cls, link)].some(isDecorated) || isEscaping(instancesOf(cls, link), link)
    );
  }),
);

function instancesOf(cls: ClassNode, link: Link): ts.Node[] {
  const members = [...ancestorsOf(cls, link)].flatMap((from) => [...from.members]);
  const isOwn = (node: ts.Node): boolean =>
    isSelf(node) || node.kind === ts.SyntaxKind.MetaProperty;
  const selves = members.flatMap(nodesOf(link)).filter(isOwn);
  return [...(makersOf(link).get(cls) ?? []), ...selves, cls];
}

function isAnyModule({ expression, arguments: args }: ts.CallExpression): boolean {
  const callee = expression.getText();
  return (
    callee === "import.meta.glob" ||
    (/^(import|require)$/.test(callee) && !ts.isStringLiteral(args[0]))
  );
}

const modulesIn = bySource(({ sources }: Link) => {
  const files = sources.filter(({ text }) => /\* as|\b(import|require)\b.*\(/.test(text));
  return files.flatMap(({ sourceFile }) =>
    ownNodes(sourceFile).filter((node) => {
      const { parent } = node;
      if (ts.isCallExpression(node)) return isAnyModule(node);
      if (ts.isStringLiteral(node))
        return ts.isCallExpression(parent) || /\* as/.test(parent.getText());
      if (!ts.isIdentifier(node) || importsOf(sourceFile).get(node.text)?.length !== 1)
        return false;
      return !holderOf(node) && !bindingOf(node) && !isAccess(wrapping(node).parent);
    }),
  );
});

function spaceOf(name: ts.Identifier): ts.Identifier | undefined {
  const { parent: outer } = name.parent as Partial<ts.ModuleDeclaration>;
  const isDotted = ts.isModuleDeclaration(name.parent) && outer && ts.isModuleDeclaration(outer);
  const parent = isDotted ? outer : (scopeOf(name) as Partial<ts.ModuleBlock>).parent;
  const space = parent && ts.isModuleDeclaration(parent) ? parent.name : undefined;
  return space && ts.isIdentifier(space) ? (bindingOf(space) ?? space) : undefined;
}

function usesOf(name: ts.Identifier, link: Link): ts.Node[] {
  const sourceFile = name.getSourceFile();
  const uses: ts.Node[] = namesIn(ownNodes(sourceFile)).filter(
    (used) => used !== name && used.text === name.text && bindingOf(used) === name,
  );
  if (ts.isSourceFile(scopeOf(name))) uses.push(...usersOf({ sourceFile, name: name.text }, link));
  const space = spaceOf(name);
  for (const { parent } of space ? usesOf(space, link) : [])
    if (isAccess(parent) && [name.text, undefined].includes(accessName(parent))) uses.push(parent);
  return uses.map((used) => (holderOf(used) ? used.parent : used));
}

function isShared(name: ts.Identifier, link: Link): boolean {
  const space = spaceOf(name);
  if (space)
    return isShared(space, link) || usesOf(space, link).some((use) => !isAccess(use.parent));
  if (!ts.isSourceFile(scopeOf(name))) return false;
  const sourceFile = name.getSourceFile();
  let top: ts.Node = name;
  while (!ts.isSourceFile(top.parent)) top = top.parent;
  const isExported = /^export\b/.test(top.getText()) || exportedNames(sourceFile).has(name.text);
  return isExported && isTaken({ sourceFile, name: name.text }, link);
}

function isTaken({ sourceFile, name }: Linked, link: Link): boolean {
  const file = sourceFile.fileName.replace(/^.*\/|\.\w+$/g, "");
  return modulesIn(link).some((module) => {
    if (ts.isCallExpression(module)) return true;
    if (ts.isStringLiteral(module) && module.text.replace(/^.*\/|\.\w+$/g, "") === file)
      return true;
    return takenFrom(link)(module).get(sourceFile)?.has(name);
  });
}

const takenFrom = bySource((link: Link) =>
  memo((module: ts.Node) => {
    const taken = new Map<ts.SourceFile, Set<string>>();
    for (const text of link.exported(module)) {
      const { sourceFile, name } = link({ text }, module) ?? {};
      if (!sourceFile || name === undefined) continue;
      taken.set(sourceFile, (taken.get(sourceFile) ?? new Set()).add(name));
    }
    return taken;
  }),
);

const UNUSED = /^(ExpressionS|ExpressionW|Type|ImportS|ExportS)/;

function isEscaping(starts: readonly ts.Node[], link: Link): boolean {
  const pending = new Set(starts);
  const follow = (nodes: readonly ts.Node[]): boolean => {
    for (const node of nodes) pending.add(node);
    return false;
  };
  const followName = (name: ts.Node | undefined): boolean =>
    !name || !ts.isIdentifier(name) || isShared(name, link) || follow(usesOf(name, link));
  const followReturned = (returned: ts.Node): boolean => {
    let fn: ts.Node = returned;
    while (fn.parent && !isFunction(fn)) fn = fn.parent;
    const { parent: cls, kind } = fn as ts.Node;
    const name = lastName(fn);
    if (!name || kind !== ts.SyntaxKind.MethodDeclaration || !isClass(cls)) return true;
    const isAsync = /\basync\b|\*/.test(fn.getText().split("(")[0]);
    follow(instancesOf(cls, link));
    return accessesOf(name, link).some((used) => {
      if (!mayHold(heldAt(used), cls, isStatic(fn), link)) return false;
      const access = isAccess(used) ? used : used.parent;
      const { parent } = wrapping(access);
      const isCall = ts.isCallExpression(parent) && unwrapped(parent.expression) === access;
      return !isCall || isAsync || follow([parent]);
    });
  };
  const isUnreadUse = (node: ts.Node): boolean => {
    if (ts.isClassDeclaration(node)) return followName(node.name ?? defaultName(node));
    const at = wrapping(node);
    const { parent } = at;
    const { name, initializer, expression } = parent as Partial<
      ts.VariableDeclaration & ts.CallExpression
    >;
    if (UNUSED.test(ts.SyntaxKind[parent.kind])) return false;
    if (isAccess(parent) && expression === at)
      return /^(constructor|prototype)?$/.test(accessName(parent) ?? "");
    if (ts.isNewExpression(parent)) return expression !== at;
    if (ts.isCallExpression(parent)) return at.kind !== ts.SyntaxKind.SuperKeyword;
    if (parent.kind === ts.SyntaxKind.ReturnStatement) return followReturned(parent);
    if (initializer === at && /^Variable/.test(ts.SyntaxKind[parent.kind])) return followName(name);
    if (!ts.isExportAssignment(parent)) return true;
    const exported = { sourceFile: parent.getSourceFile(), name: "default" };
    return isTaken(exported, link) || follow(usersOf(exported, link));
  };
  for (const node of pending) if (isUnreadUse(node)) return true;
  return false;
}

function isSelf(node: ts.Node): boolean {
  return node.kind === ts.SyntaxKind.ThisKeyword || node.kind === ts.SyntaxKind.SuperKeyword;
}

function isComputed(access: ts.Node): boolean {
  const { argumentExpression: key } = access as Partial<ts.ElementAccessExpression>;
  return key !== undefined && !ts.isNumericLiteral(key) && accessName(access) === undefined;
}

function isNamed(access: ts.Node): boolean {
  const { parent } = wrapping(access);
  return (
    !isComputed(access) || (ts.isCallExpression(parent) && unwrapped(parent.expression) === access)
  );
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

function isTakenKey(node: ts.Node): boolean {
  const { parent } = node;
  const { propertyName, name } = parent as Partial<ts.BindingElement>;
  const kind = ts.SyntaxKind[parent.kind];
  if (kind === "BindingElement")
    return ts.SyntaxKind[parent.parent.kind][0] === "O" && (propertyName ?? name) === node;
  return /^(Shorthand)?PropertyA/.test(kind) && name === node && !!writtenFrom(parent.parent);
}

const membersOf = bySource((sourceFile) => {
  const members = new Map<string, ts.Node[]>();
  const news: ts.NewExpression[] = [];
  const classes: ClassNode[] = [];
  for (const node of ownNodes(sourceFile)) {
    if (ts.isNewExpression(node)) news.push(node);
    if (isClass(node)) classes.push(node);
    const { name } = node as Partial<ts.NamedMemberBase>;
    const isKeyed = isAccess(node) && !name;
    const isNamed = !name && (holderOf(node) || isTakenKey(node));
    const own = isKeyed ? accessName(node) : isNamed ? lastName(node) : undefined;
    const text = isComputed(node) ? "" : own;
    if (text === undefined) continue;
    const named = members.get(text) ?? [];
    named.push(node);
    members.set(text, named);
  }
  return { members, news, classes };
});

const CALLS_COMPUTED = /\]\s*\(/;

const accessedAs = bySource(({ sources }: Link) =>
  memo((name: string) =>
    sources
      .filter(({ text }) => text.includes(name) || CALLS_COMPUTED.test(text))
      .flatMap(({ sourceFile }) =>
        [name, ""].flatMap((key) => membersOf(sourceFile).members.get(key) ?? []),
      ),
  ),
);

function accessesOf(name: string, link: Link): readonly ts.Node[] {
  return accessedAs(link)(name);
}

const makersOf = bySource((link: Link) => {
  const makers = new Map<ClassNode, ts.NewExpression[]>();
  for (const { text, sourceFile } of link.sources) {
    for (const made of /\bnew\b/.test(text) ? membersOf(sourceFile).news : []) {
      const classes = classesMade(made.expression, link);
      if (isMadeBySelf(made, link)) classes.push(...classes.flatMap(heirsOf(link)));
      for (const owner of new Set(classes.flatMap((cls) => [...ancestorsOf(cls, link)])))
        makers.set(owner, [...(makers.get(owner) ?? []), made]);
    }
  }
  return makers;
});

const BUILT_IN =
  /^(console|globalThis|structuredClone|Intl|BigInt|Error|Date|[A-Z]\w*(Array|Error))$/;
const BUILT_IN_HOLDER =
  /^(Object|Reflect|JSON|Math|Promise|Array|String|Number|Boolean|Symbol|(Weak)?(Map|Set))$/;

function isBuiltIn(root: ts.Node, ...names: readonly RegExp[]): boolean {
  const isGlobal = ts.isIdentifier(root) && !isImported(root) && !bindingOf(root);
  return isGlobal && names.some((name) => name.test(root.getText()));
}

const LIST = /^Array$/;
const PRIMITIVE_TYPE = /^(Literal|(String|Number|Boolean|BigInt|Symbol|Undefined)Keyword)/;
const COLLECTION_TYPE = /^(Readonly)?((Weak)?(Map|Set)|Array)$/;

function isCollectionType(type: ts.Node | undefined): boolean {
  if (!type) return false;
  const { types } = type as Partial<ts.UnionTypeNode>;
  const kind = ts.SyntaxKind[type.kind];
  if (kind === "UnionType") {
    const present = types!.filter((own) => !/^(null|undefined)$/.test(own.getText()));
    return present.length > 0 && present.every(isCollectionType);
  }
  if (kind === "ParenthesizedType" || kind === "TypeOperator")
    return isCollectionType((type as ts.ParenthesizedTypeNode).type);
  if (ts.isTypeReferenceNode(type)) return isBuiltIn(type.typeName, COLLECTION_TYPE);
  if (ts.isNewExpression(type)) return isBuiltIn(type.expression, COLLECTION, LIST);
  return kind === "ArrayType" || kind === "TupleType";
}

function isCollection(value: ts.Node): boolean {
  if (isCollectionType(value)) return true;
  if (ts.isTypeReferenceNode(value))
    for (let type: ts.Node = value; /Type/.test(ts.SyntaxKind[type.kind]); type = type.parent)
      if (isCollectionType(type)) return true;
  if (ts.isNewExpression(value)) return isBuiltIn(value.expression, COLLECTION, LIST);
  if (!ts.isCallExpression(value)) return false;
  const callee = unwrapped(value.expression);
  const isMade = isAccess(callee) && /^(from|of)$/.test(accessName(callee) ?? "");
  return isMade && isBuiltIn(callee.expression, LIST);
}

function itemOf(held: ts.Node, link: Link): ts.Node[] {
  if (!ts.isTypeReferenceNode(held))
    return [isCollection(held) ? (held as Called).expression : held];
  if (!isCollectionType(held))
    return [instanceClasses([held], link).length > 0 ? held : held.typeName];
  const item = held.typeArguments?.at(-1);
  const isRead = item && ts.isTypeReferenceNode(item) && !isCollectionType(item);
  return isRead ? [] : [item ?? held.typeName];
}

function typeNamed(name: ts.Node | undefined, link: Link): ts.Node | undefined {
  if (!name || !ts.isIdentifier(name)) return undefined;
  const { parent } = importedBinding(link)(name) ?? bindingOf(name) ?? {};
  return parent && /^(TypeAlias|Interface)/.test(ts.SyntaxKind[parent.kind]) ? parent : undefined;
}

function resolvedType(from: ts.Node | undefined, link: Link): ts.Node | undefined {
  const seen = new Set<ts.Node>();
  let type = from;
  while (type && !seen.has(type)) {
    seen.add(type);
    const kind = ts.SyntaxKind[type.kind];
    const { types = [] } = type as Partial<ts.UnionTypeNode>;
    const present = types.filter((own) => !/^(null|undefined)$/.test(own.getText()));
    const named = typeNamed((type as Partial<ts.TypeReferenceNode>).typeName, link);
    if (kind === "UnionType" && present.length === 1) type = present[0];
    else if (/^(Parenthesized|Named|Optional|TypeOp|TypeAl)/.test(kind))
      type = (type as ts.ParenthesizedTypeNode).type;
    else if (named) type = named;
  }
  return type;
}

function itemType(type: ts.Node | undefined, link: Link, at?: number): ts.Node | undefined {
  const { elements, elementType, typeArguments } = (type ?? {}) as Partial<ts.TupleTypeNode> &
    Partial<ts.ArrayTypeNode> &
    Partial<ts.TypeReferenceNode>;
  if (!isCollectionType(type)) return undefined;
  const item = elements ? elements[at ?? -1] : (elementType ?? typeArguments?.at(-1));
  return resolvedType(item, link);
}

function listType(list: ts.Node, link: Link): ts.Node | undefined {
  const at = wrapping(list);
  const { parent } = at;
  const { type } = parent as Partial<ts.VariableDeclaration>;
  return type ? resolvedType(type, link) : (typeAround(at, link) ?? typeHeld(link)(at));
}

function typeAround(at: ts.Node, link: Link): ts.Node | undefined {
  const { parent } = at;
  if (ts.isBinaryExpression(parent))
    return parent.right === at ? typeHeld(link)(parent.left) : undefined;
  if (parent.kind === ts.SyntaxKind.PropertyAssignment)
    return memberType(listType(parent.parent, link), lastName(parent), link);
  if (ts.isArrayLiteralExpression(parent)) {
    const index = [...parent.elements].indexOf(at as ts.Expression);
    return itemType(listType(parent, link), link, index);
  }
  const callee = ts.isCallExpression(parent) ? unwrapped(parent.expression) : undefined;
  if (!ts.isCallExpression(parent) || !callee || !isAccess(callee)) return undefined;
  const name = accessName(callee) ?? "";
  const first = name === "set" ? 1 : name === "splice" ? 2 : 0;
  const isItem =
    ADDS_ITEM.includes(name) && [...parent.arguments].indexOf(at as ts.Expression) >= first;
  return isItem ? itemType(typeHeld(link)(callee.expression), link) : undefined;
}

function isOfClasses(
  from: ts.Node | undefined,
  link: Link,
  around: readonly ts.Node[] = [],
): boolean {
  const type = resolvedType(from, link);
  if (!type || around.includes(type)) return false;
  const { types, elements, elementType, typeArguments } = type as Partial<ts.UnionTypeNode> &
    Partial<ts.TupleTypeNode> &
    Partial<ts.ArrayTypeNode> &
    Partial<ts.TypeReferenceNode>;
  const isHeld = (own: ts.Node): boolean => isOfClasses(own, link, [...around, type]);
  if (type.kind === ts.SyntaxKind.UnionType) return types!.every(isHeld);
  if (!isCollectionType(type))
    return (
      PRIMITIVE_TYPE.test(ts.SyntaxKind[type.kind]) ||
      (ts.isTypeReferenceNode(type) && instanceClasses([type], link).length > 0)
    );
  const items = elements ?? typeArguments ?? (elementType ? [elementType] : []);
  return items.length > 0 && items.every(isHeld);
}

function memberType(type: ts.Node | undefined, key: string | undefined, link: Link) {
  const shapes = new Set([type]);
  for (const shape of shapes) {
    if (!shape) continue;
    const { members, types, heritageClauses, typeName, typeArguments } =
      shape as Partial<ts.InterfaceDeclaration> &
        Partial<ts.IntersectionTypeNode> &
        Partial<ts.TypeReferenceNode>;
    if (typeName && isBuiltIn(typeName, /^Record$/)) return resolvedType(typeArguments?.[1], link);
    const isShape = /^(TypeLiteral|Interface)/.test(ts.SyntaxKind[shape.kind]);
    const listed = isShape ? [...members!] : [];
    const member =
      listed.find((own) => key !== undefined && lastName(own) === key) ??
      listed.find(({ kind }) => kind === ts.SyntaxKind.IndexSignature);
    if (member) return resolvedType((member as Partial<ts.PropertyDeclaration>).type, link);
    if (shape.kind === ts.SyntaxKind.IntersectionType)
      for (const own of types!) shapes.add(resolvedType(own, link));
    for (const base of isShape ? (heritageClauses ?? []).flatMap((own) => [...own.types]) : []) {
      const { typeName: name, expression } = base as Partial<ts.TypeReferenceNode> &
        Partial<ts.ExpressionWithTypeArguments>;
      shapes.add(resolvedType(typeNamed(name ?? expression, link), link));
    }
  }
  return undefined;
}

function agreedType(types: readonly (ts.Node | undefined)[]): ts.Node | undefined {
  return types.length === 1 || types.every(isCollectionType) ? types[0] : undefined;
}

const typeHeld = bySource((link: Link) =>
  guarded(
    (node: ts.Node) => resolvedType(typeOfValue(node, link), link),
    () => undefined,
  ),
);

function typeOfValue(node: ts.Node, link: Link): ts.Node | undefined {
  const held = typeHeld(link);
  const isOpen = ({ type }: Partial<ts.AsExpression>): boolean =>
    type !== undefined && /^(any|unknown)$/.test(type.getText());
  const fieldType = (holder: ts.Expression, key: string | undefined): ts.Node | undefined => {
    const values = valuesOf(link)(holder);
    if (values.some((value) => isUnread(value, link))) return undefined;
    const members = values.flatMap((value) => {
      const { classes, isStaticHeld } = classesHeld(value, link);
      return classes.flatMap((cls) => fieldsNamed([...ancestorsOf(cls, link)], key, isStaticHeld));
    });
    return agreedType([...new Set(members)].map(declared));
  };
  const declared = (declaration: ts.Node | undefined): ts.Node | undefined => {
    if (!declaration) return undefined;
    if (declaration.kind === ts.SyntaxKind.BindingElement) {
      const { propertyName, name, dotDotDotToken } = declaration as ts.BindingElement;
      const pattern = declaration.parent as ts.BindingPattern;
      const at = [...pattern.elements].findIndex((own) => own === declaration);
      if (dotDotDotToken) return undefined;
      if (pattern.kind !== ts.SyntaxKind.ArrayBindingPattern) {
        const key = lastName(propertyName ?? name);
        const { initializer: holder, type } = pattern.parent as Partial<ts.VariableDeclaration>;
        const isField = pattern.parent.kind === ts.SyntaxKind.VariableDeclaration && !type;
        const taken = memberType(declared(pattern.parent), key, link);
        return taken ?? (isField && holder ? fieldType(holder, key) : undefined);
      }
      const looped = loopedOver(pattern.parent);
      const loop = looped && unwrapped(looped);
      const isCall = loop !== undefined && ts.isCallExpression(loop);
      const callee = isCall ? unwrapped(loop.expression) : undefined;
      const isNamed = callee && isAccess(callee) && accessName(callee) === "entries";
      const listed = isNamed ? held(callee.expression) : undefined;
      const entries = isCollectionType(listed) ? listed : looped && held(looped);
      const isMap = /^(new\s+)?(Readonly)?Map\b/.test(entries?.getText() ?? "");
      if (isCollectionType(listed) || (isMap && !isCall))
        return at === 1 ? itemType(entries, link) : undefined;
      return itemType(declared(pattern.parent), link, at);
    }
    const { type, initializer } = declaration as Partial<ts.VariableDeclaration>;
    if (type) return resolvedType(type, link);
    for (let value: ts.Node | undefined = initializer; value && isWrapped(value);)
      if (isOpen(value as Partial<ts.AsExpression>)) return undefined;
      else value = value.expression;
    if (initializer) return held(initializer);
    const looped = loopedOver(declaration);
    if (looped) return itemType(held(looped), link);
    const isParameter = declaration.kind === ts.SyntaxKind.Parameter;
    const passer =
      isParameter && isFunction(declaration.parent) ? passerOf(declaration) : undefined;
    return passer?.isItem ? itemType(held(passer.holder), link) : undefined;
  };
  if (isWrapped(node)) {
    const { type } = node as Partial<ts.AsExpression>;
    return type && !isOpen({ type }) ? type : held(node.expression);
  }
  if (node.kind === ts.SyntaxKind.AwaitExpression) {
    const type = held((node as ts.AwaitExpression).expression);
    const { typeName, typeArguments } = (type ?? {}) as Partial<ts.TypeReferenceNode>;
    const isPromise = typeName !== undefined && isBuiltIn(typeName, /^Promise(Like)?$/);
    return isPromise ? typeArguments?.[0] : type;
  }
  const name = ts.isIdentifier(node) ? bindingOf(node) : undefined;
  if (name) return declared(name.parent);
  if (ts.isNewExpression(node))
    return isBuiltIn(node.expression, COLLECTION, LIST) ? node : undefined;
  if (ts.isBinaryExpression(node) && /^(\?\?|\|\|)=?$/.test(node.operatorToken.getText()))
    return agreedType([held(node.left), held(node.right)]);
  if (ts.isCallExpression(node)) {
    const callee = unwrapped(node.expression);
    const functions = valuesOf(link)(callee).filter(isFunction);
    if (functions.length > 0)
      return agreedType(functions.map(({ type }) => resolvedType(type, link)));
    if (!isAccess(callee)) return undefined;
    const called = accessName(callee) ?? "";
    if (TAKES_ITEM.test(called)) return itemType(held(callee.expression), link);
    return KEEPS_ITEMS.test(called) ? held(callee.expression) : undefined;
  }
  if (!isAccess(node)) return undefined;
  const key = accessName(node);
  const holder = held(node.expression);
  const { argumentExpression } = node as Partial<ts.ElementAccessExpression>;
  const index = argumentExpression?.getText() ?? "";
  const at = /^\d+$/.test(index) ? Number(index) : undefined;
  const isItem = key === undefined || at !== undefined;
  const taken = (isItem ? itemType(holder, link, at) : undefined) ?? memberType(holder, key, link);
  return taken ?? fieldType(node.expression, key);
}

function loopedOver(declaration: ts.Node): ts.Expression | undefined {
  const loop = declaration.parent?.parent as Partial<ts.ForOfStatement> | undefined;
  return loop?.kind === ts.SyntaxKind.ForOfStatement ? loop.expression : undefined;
}

function isUnreadCall({ expression }: Called, link: Link): boolean {
  const callee = unwrapped(expression);
  let root: ts.Node = callee;
  while (isAccess(root) || ts.isCallExpression(root)) root = unwrapped(root.expression);
  if (isBuiltIn(root, BUILT_IN, BUILT_IN_HOLDER)) return false;
  const values = valuesOf(link)(callee);
  if (values.some((value) => isFunction(value) || isClass(value) || isSelf(value))) return false;
  const isNamed = isAccess(callee) && /^\D/.test(accessName(callee) ?? "");
  if (isNamed && isCollectionType(typeHeld(link)(callee.expression))) return false;
  const holder = isAccess(callee) ? valuesOf(link)(callee.expression) : values;
  return holder.some((value) => !(isNamed && isCollection(value)) && isUnread(value, link));
}

type Called = ts.CallExpression | ts.NewExpression;

const handedOver = bySource((link: Link) =>
  link.sources.flatMap(({ sourceFile }) =>
    ownNodes(sourceFile).flatMap((call) => {
      if (!ts.isCallExpression(call) && !ts.isNewExpression(call)) return [];
      const args = [...(call.arguments ?? [])];
      if (args.length < 2) return [];
      const made = args.map((arg) => instanceClasses(valuesOf(link)(arg), link));
      if (made.every(({ length }) => length === 0) || !isUnreadCall(call, link)) return [];
      return made.flatMap((classes, i) =>
        classes.map((cls) => ({ cls, others: args.filter((_, at) => at !== i) })),
      );
    }),
  ),
);

/** @noRailsEquivalent PERMANENT */
export function handedTo(member: ts.ClassElement, link: Link): ts.Node[] {
  if (isStatic(member) || !isClass(member.parent)) return [];
  const isMember = ({ cls }: { cls: ClassNode }): boolean =>
    nearest([...ancestorsOf(cls, link)], lastName(member), false).includes(member);
  return handedOver(link)
    .filter(isMember)
    .flatMap(({ others }) => others);
}

function usersOfMember(member: ts.ClassElement, link: Link): ts.Node[] {
  const name = lastName(member);
  const owner = member.parent as ClassNode;
  if (member.kind === ts.SyntaxKind.Constructor) {
    return makersOf(link).get(owner) ?? [];
  }
  if (name === undefined) return [];
  const handed = functionOf(member) ? handedTo(member, link) : [];
  const users = accessesOf(name, link).filter((used) => {
    const holders = holdersOf(used, isStatic(member), link);
    const holder = heldAt(used);
    const isUnreadHolder =
      holders.includes(undefined) || (holder && valuesOf(link)(holder).some(isReplaced));
    return (
      (isUnreadHolder && !isComputed(used)) ||
      holders.some((holder) => {
        if (!holder) return false;
        if (!isComputed(used)) return canReach(member, holder, link);
        return isRelated(holder.from, owner, link);
      })
    );
  });
  return [...users, ...handed];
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

function declaredAs({ sourceFile, name }: Linked): ts.Identifier | undefined {
  if (name === "default") return [...defaultNames(sourceFile).values()][0];
  const named = bindingsOf(sourceFile).get(name);
  return named?.find(({ scope }) => ts.isSourceFile(scope))?.name;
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

const importedBy = bySource((link: Link) => {
  const known = new Map<string, ReadonlySet<ts.Node>>();
  return memo((isWhole: boolean) => memo((start: Unit) => nodesFrom(start, link, isWhole, known)));
});

/** @noRailsEquivalent PERMANENT */
export function importedNodes(start: ts.Node, link: Link, isWhole: boolean): ReadonlySet<ts.Node> {
  return importedBy(link)(isWhole)(unitAt(start)[0] ?? unitsOf(start.getSourceFile())[0]);
}

const selfMadeIn = bySource((link: Link) =>
  memo((method: ts.Node) => {
    const news = isStatic(method) ? nodesOf(link)(method).filter(ts.isNewExpression) : [];
    return news.filter((made) => isMadeBySelf(made, link));
  }),
);

const unitsIn = bySource((method: ts.Node) =>
  unitsOf(method.getSourceFile()).filter(({ root }) => isWithin(root, method)),
);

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
  const linked = new Set([start, ...(isWhole ? unitsOf(file) : [])]);
  const callers = new Set([start]);
  const follow = (unit: Unit, isUp: boolean): void => {
    if (isUp && !callers.has(unit) && callers.add(unit)) linked.delete(unit);
    linked.add(unit);
  };
  const enter = (method: ts.Node): void => {
    if (statics.has(method) || !statics.add(method)) return;
    const { parent } = method;
    if (isWhole && isClass(parent) && isOpen(link)(parent)) parent.members.forEach(enter);
    readAccesses(nodesOf(link)(method));
    selfMadeIn(link)(method).forEach(makeSelf);
    for (const other of unitsIn(method)) if (inStatics.add(other)) follow(other, false);
    for (const user of sharersOf(link)(method as ts.ClassElement)) follow(user, true);
  };
  const make = (cls: ClassNode): void => {
    if (made.has(cls) || !made.add(cls)) return;
    for (const from of [undefined, ...ancestorsOf(cls, link)])
      for (const access of accesses.get(from)?.values() ?? []) pending.push([cls, access]);
  };
  const makeSelf = (made: ts.NewExpression): void => {
    for (const cls of classesMade(made.expression, link).flatMap(heirsOf(link))) {
      if (!isUsed(link)(cls)) continue;
      make(cls);
      for (const { members } of ancestorsOf(cls, link))
        members.filter((m) => !isStatic(m) && !isMethod(m)).forEach(enter);
    }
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
  for (const unit of linked) {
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
  }
  for (const cls of isWhole ? new Set([...statics].map(({ parent }) => parent as ClassNode)) : [])
    if (cls.members.every((member) => statics.has(member)))
      unitAt(cls).forEach((unit) => linked.add(unit));
  const others = [...linked].filter(({ root }) => isWhole || root.getSourceFile() !== file);
  const entered = [...statics].filter((method) => !unitAt(method).some((unit) => linked.has(unit)));
  const roots = [...others.map(({ root }) => root), ...entered];
  const at = roots.map((root) => `${root.getSourceFile().fileName}:${root.pos}`);
  const nodes = others.flatMap(({ nodes }) => nodes);
  const id = at.sort().join();
  if (!known.has(id)) known.set(id, new Set([...nodes, ...entered.flatMap(nodesOf(link))]));
  return known.get(id)!;
}
