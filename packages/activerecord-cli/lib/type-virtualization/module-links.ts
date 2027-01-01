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

function valuesIn(node: ts.Node, link: Link, seen = new Set<ts.Node>()): ts.Node[] {
  if (isWrapped(node)) {
    const { type } = node as Partial<ts.AsExpression>;
    return [...typesIn(type), ...valuesIn(node.expression, link, seen)];
  }
  if (seen.has(node)) return [];
  seen.add(node);
  const through = (nodes: readonly ts.Node[]): ts.Node[] =>
    nodes.flatMap((n) => valuesIn(n, link, seen));
  const itemsIn = (holders: readonly ts.Node[], at?: number): ts.Node[] =>
    holders.flatMap((held): ts.Node[] => {
      if (held.kind === ts.SyntaxKind.TypeReference) return [held];
      const made = ts.isNewExpression(held) ? held.expression.getText() : "";
      const isKnown = /^(Weak)?(Map|Set)$/.test(made);
      const added = isKnown ? through(itemsAdded(held, link)) : [];
      if (ts.isNewExpression(held) && isKnown) {
        const listed = itemsIn(through(held.arguments ?? []));
        return [...(made.endsWith("Map") ? itemsIn(listed, 1) : listed), ...added];
      }
      if (!ts.isArrayLiteralExpression(held)) return [];
      const { elements } = held;
      const isSpread = elements.some(({ kind }) => kind === ts.SyntaxKind.SpreadElement);
      const taken = at === undefined || isSpread ? [...elements] : elements.slice(at, at + 1);
      const own = taken.flatMap((item) =>
        item.kind === ts.SyntaxKind.SpreadElement
          ? itemsIn(through([(item as ts.SpreadElement).expression]))
          : through([item]),
      );
      return [...own, ...through(itemsAdded(held, link))];
    });
  const passedTo = (param: ts.Node): ts.Node[] => {
    const fn = param.parent as ts.FunctionExpression;
    const { parent: call } = wrapping(fn);
    const callee = ts.isCallExpression(call) ? unwrapped(call.expression) : undefined;
    if (!callee || callee === fn || !isAccess(callee)) return [];
    const at = [...fn.parameters].findIndex((own) => own === param);
    const name = accessName(callee) ?? "";
    if (name === "then") return at === 0 ? through([callee.expression]) : [];
    const isItem = name === "sort" ? at < 2 : at === (/^reduce/.test(name) ? 1 : 0);
    return isItem && ITERATES.test(name) ? itemsIn(through([callee.expression])) : [];
  };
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
  const heldIn = (
    declaration: ts.Node,
    isSame?: (holder: ts.Expression | undefined) => boolean,
  ): ts.Node[] => {
    const { name, initializer, type } = declaration as Partial<ts.VariableDeclaration>;
    const kind = ts.SyntaxKind[declaration.kind];
    if (kind === "BindingElement") return takenBy(declaration as ts.BindingElement);
    if (kind === "ShorthandPropertyAssignment") return through([name!]);
    if (kind === "GetAccessor") return through(returnsOf(declaration as ts.FunctionDeclaration));
    if (!/^(Var|Param|Property[DA])/.test(kind)) return [declaration];
    const written = name && ts.isIdentifier(name) && isBinding(name) ? assignmentsTo(name) : [];
    const assigned = isSame ? membersAssigned(link)(lastName(name) ?? "") : [];
    const own = assigned.filter(({ holder }) => isSame!(holder)).map(({ value }) => value);
    const loop = declaration.parent.parent as Partial<ts.ForOfStatement> | undefined;
    const isLooped = loop?.kind === ts.SyntaxKind.ForOfStatement && !initializer;
    const items = isLooped ? itemsIn(through([loop.expression!])) : [];
    const isParameter = declaration.kind === ts.SyntaxKind.Parameter;
    if (isParameter && isFunction(declaration.parent)) items.push(...passedTo(declaration));
    const values = [...(initializer ? [initializer] : []), ...written.map(({ value }) => value)];
    const isOpen = isParameter || written.some((w) => w.taken);
    const held = [...through([...values, ...own, ...typesIn(type)]), ...items];
    return isOpen || isLooped || held.length === 0 ? [...held, declaration] : held;
  };
  const membersIn = (holders: readonly ts.Node[], key: string | undefined): ts.Node[] =>
    holders.flatMap((held): ts.Node[] => {
      if (ts.isModuleDeclaration(held)) {
        const names = namesIn(nodesIn(held)).filter(isBinding);
        const isOwn = (n: ts.Identifier): boolean => scopeOf(n).parent === held && n.text === key;
        return names.filter(isOwn).flatMap(({ parent }) => heldIn(parent));
      }
      if (ts.isObjectLiteralExpression(held)) {
        const isSame = (holder: ts.Expression | undefined): boolean =>
          mayHold(holder, held, undefined, link);
        const own = held.properties.filter((property) => lastName(property) === key);
        return own.flatMap((property) => heldIn(property, isSame));
      }
      const around = isSelf(held) ? memberAround(held) : undefined;
      const isStaticHeld = around ? isStatic(around) : isClass(held);
      const cls = (around?.parent ?? held) as ClassNode;
      return (isStaticHeld ? [cls] : instanceClasses([held], link)).flatMap((from) => {
        const all = [...ancestorsOf(from, link)];
        const own = nearest(all, key, isStaticHeld);
        const members =
          own.length > 0 || isStaticHeld ? own : all.flatMap((c) => propertiesIn(c, key));
        const isSame = (holder: ts.Expression | undefined): boolean =>
          mayHold(holder, from, isStaticHeld, link);
        return members.flatMap((member) => heldIn(member, isSame));
      });
    });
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
    if (items.length > 0) return [...items, node];
    const members = membersIn(holders, key);
    return members.length > 0 ? members : [node];
  }
  if (node.kind === ts.SyntaxKind.AwaitExpression)
    return through([(node as ts.AwaitExpression).expression]);
  if (ts.isCallExpression(node)) {
    const callee = unwrapped(node.expression);
    if (/^Promise\.(resolve|all)$/.test(callee.getText())) return through(node.arguments);
    const functions = valuesIn(callee, link, new Set(seen)).filter(isFunction);
    if (functions.length > 0) return through(functions.flatMap(returnsOf));
    const isItem = TAKES_ITEM.test(accessName(callee) ?? "");
    if (!isItem && !KEEPS_ITEMS.test(accessName(callee) ?? "")) return [node];
    const holders = through([(callee as ts.PropertyAccessExpression).expression]);
    return [...(isItem ? itemsIn(holders) : holders), node];
  }
  const { whenTrue, whenFalse } = node as Partial<ts.ConditionalExpression>;
  if (whenTrue && whenFalse) return through([whenTrue, whenFalse]);
  if (ts.isBinaryExpression(node) && /^(=|(\?\?|\|\||&&)=?)$/.test(node.operatorToken.getText()))
    return through([node.left, node.right]);
  return [node];
}

const TAKES_ITEM = /^(at|get|pop|shift|find|findLast)$/;
const KEEPS_ITEMS = /^(filter|slice|concat|reverse|sort|to(Reversed|Sorted)|values|catch|finally)$/;
const ADDS_ITEM = ["push", "unshift", "add", "set"];

function itemsAdded(list: ts.Node, link: Link): ts.Node[] {
  return ADDS_ITEM.flatMap((name) => accessesOf(name, link)).flatMap((used) => {
    const callee = isAccess(used) ? used : used.parent;
    const { parent: call } = wrapping(callee);
    if (!isAccess(callee) || !ts.isCallExpression(call)) return [];
    if (!ADDS_ITEM.includes(accessName(callee) ?? "")) return [];
    return valuesOf(link)(callee.expression).includes(list) ? [...call.arguments] : [];
  });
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

const membersAssigned = bySource((link: Link) =>
  memo((name: string) =>
    accessesOf(name, link).flatMap((node) => {
      const holder = heldAt(node);
      const written = holder && writtenFrom(isAccess(node) ? node : node.parent);
      return written ? [{ holder, value: written.nested ? node : written.value }] : [];
    }),
  ),
);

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
    const types = /Type/.test(ts.SyntaxKind[value.kind]) ? typesIn(value) : [];
    return types.flatMap(({ typeName }) => classesNamed(typeName, link));
  });
}

function isUnread(value: ts.Node, link: Link): boolean {
  if (ts.isNewExpression(value))
    return !valuesOf(link)(value.expression).every((v) => isClass(v) || isSelf(v));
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

const LOADED_BY_NAME = /(Controller|Job|Mailer|Channel|Mailbox)$/;
const LOADED_FROM = /\/app\/(controllers|jobs|mailers|channels|mailboxes)\//;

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
    const isFramework =
      LOADED_BY_NAME.test(name?.text ?? "") || LOADED_FROM.test(cls.getSourceFile().fileName);
    return isFramework || hasImportedBase(cls, link);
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
      const holders = ts.isNewExpression(call)
        ? classesMade(call.expression, link).map((from): Holder => ({ from, isSuper: false }))
        : receiversOf(ts.isCallExpression(call) ? unwrapped(call.expression) : call, link);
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
  if (isDecorated(member) || RUN_BY_LANGUAGE.test(lastName(member)!)) return true;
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
    if (!isMethod(member) || isDecorated(member) || RUN_BY_LANGUAGE.test(lastName(member)!))
      return true;
    const heirs = heirsOf(link)(member.parent as ClassNode);
    if (heirs.some(isOpen(link))) return true;
    return callsTo(link)(member).calls.some((holder) => !holder || canReach(member, holder, link));
  }),
);

function isDecorated(node: ts.Node): boolean {
  const { modifiers } = node as Partial<ts.ClassDeclaration>;
  return modifiers?.some(({ kind }) => kind === ts.SyntaxKind.Decorator) ?? false;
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
  const selves = members.flatMap(nodesOf(link)).filter(isSelf);
  return [...(makersOf(link).get(cls) ?? []), ...selves, cls];
}

const modulesIn = bySource(({ sources }: Link) =>
  sources.flatMap(({ text, sourceFile }) => {
    const names = text.includes("* as") ? namesIn(ownNodes(sourceFile)) : [];
    const isWhole = (name: ts.Identifier): boolean =>
      importsOf(sourceFile).get(name.text)?.length === 1 && !bindingOf(name);
    return names.filter((name) => isWhole(name) && !isAccess(wrapping(name).parent));
  }),
);

function usesOf(name: ts.Identifier, link: Link): ts.Node[] {
  const sourceFile = name.getSourceFile();
  const uses = namesIn(ownNodes(sourceFile)).filter(
    (used) => used !== name && used.text === name.text && bindingOf(used) === name,
  );
  if (ts.isSourceFile(scopeOf(name))) uses.push(...usersOf({ sourceFile, name: name.text }, link));
  return uses.map((used) => (holderOf(used) ? used.parent : used));
}

const READS = /^(console\.\w+|JSON\.stringify|String|Boolean|Number|Array\.isArray|Object\.keys)$/;
const WRAPS = /^(Promise\.\w+|Object\.(values|entries|freeze)|Array\.(from|of)|Map|Set)$/;
const UNUSED =
  /^(Type|Export(Sp|D)|Import|ExpressionW|ExpressionS|If|While|Do|Prefix|Void|Delete|ForIn)/;
const KEEPS = /^(Conditional|Await|ArrayLiteral|Spread(Element|Assignment)$)/;

function isEscaping(starts: readonly ts.Node[], link: Link): boolean {
  const pending = starts.map((node): [ts.Node, isBox: boolean] => [node, false]);
  const seen = [new Set<ts.Node>(), new Set<ts.Node>()];
  const follow = (nodes: readonly ts.Node[], isBox: boolean): boolean => {
    for (const node of nodes) pending.push([node, isBox]);
    return false;
  };
  const followName = (name: ts.Node | undefined, isBox: boolean): boolean => {
    if (!name) return true;
    if (ts.isIdentifier(name)) {
      const isExport = (module: ts.Node): boolean =>
        link(name, module)?.sourceFile === name.getSourceFile();
      if (ts.isSourceFile(scopeOf(name))) follow(modulesIn(link).filter(isExport), true);
      return follow(usesOf(name, link), isBox);
    }
    const names = isBox ? namesIn(nodesIn(name)).filter(isBinding) : [];
    return names.some((taken) => followName(taken, true));
  };
  const followMember = (
    name: string | undefined,
    holder: ts.Node,
    isStaticHeld: boolean | undefined,
    use: (access: ts.Node) => boolean,
  ): boolean => {
    follow(isClass(holder) ? instancesOf(holder, link) : [holder], false);
    const isHeld = (used: ts.Node): boolean => mayHold(heldAt(used), holder, isStaticHeld, link);
    return (
      !name ||
      accessesOf(name, link)
        .filter(isHeld)
        .some((n) => use(isAccess(n) ? n : n.parent))
    );
  };
  const followDeclared = (member: ts.Node, use: (access: ts.Node) => boolean): boolean =>
    followMember(
      lastName(member),
      member.parent,
      isClass(member.parent) ? isStatic(member) : undefined,
      use,
    );
  const held =
    (isBox: boolean) =>
    (access: ts.Node): boolean =>
      isAccess(access)
        ? follow([access], isBox)
        : followName((access as Partial<ts.BindingElement>).name, isBox);
  const called =
    (isBox: boolean) =>
    (use: ts.Node): boolean => {
      const { parent } = wrapping(use);
      if (!ts.isCallExpression(parent)) return !UNUSED.test(ts.SyntaxKind[parent.kind]);
      return wrapping(parent.expression) !== wrapping(use) || follow([parent], isBox);
    };
  const followReturned = (fn: ts.Node, isBox: boolean): boolean => {
    const node = wrapping(fn);
    const { parent } = node;
    const member = /^Property/.test(ts.SyntaxKind[parent.kind]) ? parent : fn;
    const use = fn.kind === ts.SyntaxKind.GetAccessor ? held : called;
    if (isClass(member.parent) || ts.isObjectLiteralExpression(member.parent))
      return followDeclared(member, use(isBox));
    if (ts.isCallExpression(parent)) {
      const name = accessName(unwrapped(parent.expression)) ?? "";
      if (parent.expression !== node && !ITERATES.test(name)) return true;
      const isKept = parent.expression === node || /^(map|flatMap|then|catch|reduce)/.test(name);
      return isKept && follow([parent], isBox || parent.expression !== node);
    }
    const { name = (parent as Partial<ts.VariableDeclaration>).name } =
      fn as ts.FunctionDeclaration;
    return !name || !ts.isIdentifier(name) || usesOf(name, link).some(called(isBox));
  };
  const followArgument = (call: ts.CallExpression, at: ts.Node, isBox: boolean): boolean => {
    const callee = unwrapped(call.expression);
    const args = [...call.arguments];
    if (READS.test(callee.getText())) return false;
    if (WRAPS.test(callee.getText())) return follow([call], true);
    if (callee.getText() === "Object.assign")
      return follow([call, ...valuesOf(link)(args[0])], true);
    if (isAccess(callee) && ADDS_ITEM.includes(accessName(callee) ?? "")) {
      const lists = valuesOf(link)(callee.expression).filter(
        (v) => !/Type/.test(ts.SyntaxKind[v.kind]),
      );
      const isList = (list: ts.Node): boolean => /^(\[|new (Map|Set)\b)/.test(list.getText());
      if (lists.length > 0 && lists.every(isList)) return follow([call, ...lists], true);
    }
    const made = ts.isNewExpression(call) ? classesMade(callee, link) : [];
    const constructors = made.flatMap((cls) => {
      const members = [...ancestorsOf(cls, link)].flatMap((from) => [...from.members]);
      return members.find(({ kind }) => kind === ts.SyntaxKind.Constructor) ?? [];
    });
    const functions = made.length > 0 ? constructors : valuesOf(link)(callee);
    if (made.length + functions.length === 0) return true;
    return functions.some((fn) => {
      if (!isFunction(fn) || !fn.body || /\barguments\b/.test(fn.body.getText())) return true;
      const own = fn.parameters.filter(({ name }) => name.getText() !== "this");
      const isMany =
        own.some((param) => param.dotDotDotToken) ||
        args.some(({ kind }) => kind === ts.SyntaxKind.SpreadElement);
      const index = args.findIndex((arg) => arg === at);
      return (isMany ? own : own.slice(index, index + 1)).some(
        (param) =>
          followName(param.name, isBox || isMany) ||
          (param.modifiers &&
            followMember(lastName(param), fn.parent, false, held(isBox || isMany))),
      );
    });
  };
  const followWrite = (target: ts.Expression, isBox: boolean): boolean => {
    if (ts.isIdentifier(target))
      return followName(bindingOf(target) ?? importedBinding(link)(target), isBox);
    if (!isAccess(target)) return isBox;
    return valuesOf(link)(target.expression).some((value) => {
      const around = isSelf(value) ? memberAround(value) : undefined;
      const isObject = ts.isObjectLiteralExpression(value);
      const isStaticHeld = around ? isStatic(around) : isClass(value);
      const own = around ? around.parent : value;
      const holders = isObject || isClass(own) ? [own] : instanceClasses([value], link);
      if (holders.length === 0 || (holders[0] !== own && isUnread(value, link))) return true;
      return holders.some((holder) =>
        followMember(accessName(target), holder, isObject ? undefined : isStaticHeld, held(isBox)),
      );
    });
  };
  const isUnreadUse = (node: ts.Node, isBox: boolean): boolean => {
    if (ts.isClassDeclaration(node)) return followName(node.name ?? defaultName(node), false);
    const at = wrapping(node);
    const { parent } = at;
    const { name, initializer } = parent as Partial<ts.VariableDeclaration>;
    const { expression } = parent as Partial<ts.CallExpression>;
    const kind = ts.SyntaxKind[parent.kind];
    if (UNUSED.test(kind)) return false;
    if (kind === "TemplateSpan") return /^Tagged/.test(ts.SyntaxKind[parent.parent.parent.kind]);
    if (isAccess(parent)) {
      const { parent: call } = wrapping(parent);
      if (!isBox || expression !== at) return false;
      if (!ts.isCallExpression(call) || unwrapped(call.expression) !== parent)
        return follow([parent], true);
      follow([call], true);
      const isPassed = (fn: ts.Node): boolean =>
        isFunction(fn)
          ? fn.parameters.some((param) => followName(param.name, true))
          : !/^(Num|Str|Null|Obj|Array)/.test(ts.SyntaxKind[fn.kind]);
      const callbacks = ITERATES.test(accessName(parent) ?? "") ? call.arguments : [];
      return callbacks.some((arg) => valuesOf(link)(arg).some(isPassed));
    }
    if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
      if (expression !== at) return followArgument(parent as ts.CallExpression, at, isBox);
      return ts.isCallExpression(parent) && follow([parent], true);
    }
    if (ts.isBinaryExpression(parent)) {
      const { left, operatorToken } = parent;
      const isKept = /^(\|\||\?\?|&&|,)$/.test(operatorToken.getText());
      if (!isKept && (!isWritten(left) || left === at)) return false;
      follow([parent], isBox);
      return !isKept && followWrite(unwrapped(left), isBox);
    }
    if (/^(Return|Yield|ArrowF)/.test(kind)) {
      let fn = parent;
      while (!isFunction(fn) && !ts.isSourceFile(fn)) fn = fn.parent;
      return followReturned(fn, isBox || kind === "YieldExpression");
    }
    if (kind === "ForOfStatement") {
      const { initializer: list } = parent as ts.ForOfStatement;
      return followName((list as Partial<ts.VariableDeclarationList>).declarations?.[0].name, true);
    }
    if (KEEPS.test(kind))
      return follow(
        [kind === "SpreadAssignment" ? parent.parent : parent],
        isBox || /^(Ar|Sp)/.test(kind),
      );
    if (/^(VariableD|Parameter|BindingE)/.test(kind))
      return initializer === at && followName(name, isBox);
    if (/^(Property|ShorthandProperty)/.test(kind))
      return writtenFrom(parent.parent) === undefined && followDeclared(parent, held(isBox));
    if (kind !== "ExportAssignment") return true;
    return follow(usersOf({ sourceFile: parent.getSourceFile(), name: "default" }, link), isBox);
  };
  for (let next = pending.pop(); next; next = pending.pop()) {
    const [node, isBox] = next;
    if (seen[+isBox].has(node)) continue;
    seen[+isBox].add(node);
    if (isUnreadUse(node, isBox)) return true;
  }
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

function usersOfMember(member: ts.ClassElement, link: Link): ts.Node[] {
  const name = lastName(member);
  const owner = member.parent as ClassNode;
  if (member.kind === ts.SyntaxKind.Constructor) {
    return makersOf(link).get(owner) ?? [];
  }
  if (name === undefined) return [];
  return accessesOf(name, link).filter((used) =>
    holdersOf(used, isStatic(member), link).some((holder) => {
      if (!holder) return false;
      if (!isComputed(used)) return canReach(member, holder, link);
      return isRelated(holder.from, owner, link);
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
