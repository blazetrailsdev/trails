import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";
import { computeRelativeImport } from "./auto-import.js";
import { bySource } from "./by-source.js";
import {
  bindingOf,
  declarationsOf,
  importsOf,
  isImported,
  usersOf,
  type Link,
  type Linked,
} from "./module-links.js";
import {
  isBinding,
  isMemberName,
  isSkipList,
  lastName,
  namesIn,
  nodesIn,
  readCall,
  unwrapped,
  wrapping,
  type RuntimeCall,
} from "./walker.js";

interface Hook extends Linked {
  key: string;
  receiver: string;
  expressions: ts.Expression[];
}

/** @noRailsEquivalent PERMANENT */
export interface IncludedList {
  at: number;
  receiver: string;
  value?: ts.Expression;
}

interface Include {
  module: ts.Expression;
  at: number;
  isCertain: boolean;
}

interface Includes {
  modules: ReadonlyMap<string, readonly Include[]>;
  followed: ReadonlyMap<ts.Node, Linked | undefined>;
  isNamed: boolean;
}

function readInclude(node: ts.Node): { base: ts.Expression; modules: ts.Expression[] } | undefined {
  if (!ts.isCallExpression(node) || node.expression.getText() !== "include") return undefined;
  const [base, ...modules] = node.arguments;
  return base && { base: unwrapped(base), modules };
}

function extendedModule(node: ts.Expression): ts.Expression | undefined {
  const call = unwrapped(node);
  if (!ts.isCallExpression(call) || call.expression.getText() !== "extend") return undefined;
  return call.arguments[0] && unwrapped(call.arguments[0]);
}

function keyOf({ sourceFile, name }: Linked): string {
  for (const statement of declarationsOf({ sourceFile, name }).filter(ts.isVariableStatement)) {
    for (const { name: declared, initializer } of statement.declarationList.declarations) {
      const module = declared.getText() === name && initializer && extendedModule(initializer);
      if (module && ts.isIdentifier(module) && !isImported(module))
        return `${sourceFile.fileName}#${module.text}`;
    }
  }
  return `${sourceFile.fileName}#${name}`;
}

function linkedModule(module: ts.Expression, link: Link): Linked | undefined {
  const node = unwrapped(module);
  const name = ts.isPropertyAccessExpression(node) ? node.name : node;
  if (!ts.isIdentifier(name)) return undefined;
  return isImported(name) ? link(name) : { sourceFile: name.getSourceFile(), name: name.text };
}

function expressionsOf(body: ts.Node | undefined): ts.Expression[] {
  if (!body) return [];
  if (!ts.isBlock(body)) return [unwrapped(body as ts.Expression)];
  return body.statements
    .filter(ts.isExpressionStatement)
    .map(({ expression }) => unwrapped(expression));
}

const hooksIn = bySource((sourceFile) => {
  const hooks: Hook[] = [];
  const add = (name: string, module: ts.Expression): void => {
    let literal = unwrapped(module);
    while (ts.isCallExpression(literal) && literal.arguments[0])
      literal = unwrapped(literal.arguments[0]);
    if (!ts.isObjectLiteralExpression(literal)) return;
    for (const property of literal.properties) {
      if ((property as Partial<ts.PropertyAssignment>).name?.getText() !== "[included]") continue;
      const hook = ts.isPropertyAssignment(property) ? unwrapped(property.initializer) : property;
      const { parameters, body } = hook as Partial<ts.MethodDeclaration>;
      const receiver = parameters?.find(({ name }) => name.getText() !== "this")?.name.getText();
      hooks.push({
        sourceFile,
        name,
        key: `${sourceFile.fileName}#${name}`,
        receiver: receiver ?? "",
        expressions: expressionsOf(body),
      });
    }
  };
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement)) add("default", statement.expression);
    if (ts.isVariableStatement(statement)) {
      for (const { name, initializer } of statement.declarationList.declarations)
        if (initializer) add(name.getText(), initializer);
    }
    const call = ts.isExpressionStatement(statement) && unwrapped(statement.expression);
    if (!call || !ts.isCallExpression(call)) continue;
    const { expression: callee, arguments: args } = call;
    if (!ts.isPropertyAccessExpression(callee) || callee.name.text !== "included") continue;
    const concern = extendedModule(callee.expression) ?? unwrapped(callee.expression);
    const block = args.at(-1);
    const { body } = (block ? unwrapped(block) : {}) as Partial<ts.FunctionExpression>;
    const key = keyOf({ sourceFile, name: concern.getText() });
    hooks.push({
      sourceFile,
      name: key.slice(key.lastIndexOf("#") + 1),
      key,
      receiver: "this",
      expressions: expressionsOf(body),
    });
  }
  return hooks;
});

function staticBlockOf(node: ts.Node): ts.Node | undefined {
  const { parent } = node;
  if (!parent?.parent) return undefined;
  return ts.isClassStaticBlockDeclaration(parent.parent) ? parent : staticBlockOf(parent);
}

function isUse({ parent }: ts.Node): boolean {
  const { QualifiedName, TypeQuery, TypeReference, ExportSpecifier } = ts.SyntaxKind;
  if ([QualifiedName, TypeQuery, TypeReference, ExportSpecifier].includes(parent.kind)) return true;
  return /^(PropertyAccess|ElementAccess|ExportAssignment)/.test(ts.SyntaxKind[parent.kind]);
}

function isFollowed({ sourceFile, name }: Linked, link: Link, seen = new Set<string>()): boolean {
  const { followed, isNamed } = includesOf(link);
  const key = `${sourceFile.fileName}#${name}`;
  if (seen.has(key)) return true;
  seen.add(key);
  const source = link.sources.find(({ fileName }) => fileName === sourceFile.fileName);
  if (!source || !isNamed) return false;
  const module = { sourceFile: source.sourceFile, name };
  const own = namesIn(nodesIn(source.sourceFile)).filter((n) => n.text === name && !isBinding(n));
  return [...own, ...usersOf(module, link)].every((use) => {
    const used = (isMemberName(use) ? use.parent : use) as ts.Expression;
    const node = wrapping(used);
    if (followed.has(used)) {
      const includer = followed.get(used);
      return !includer || isFollowed(includer, link, seen);
    }
    const { parent } = node;
    if (!ts.isCallExpression(parent)) return isUse(node);
    if (parent.expression.getText() !== "extend" || parent.arguments[0] !== node) return false;
    const { parent: outer } = wrapping(parent);
    const extended = outer as ts.VariableDeclaration;
    if (outer.kind !== ts.SyntaxKind.VariableDeclaration)
      return ts.isPropertyAccessExpression(outer) || ts.isExpressionStatement(outer);
    const target = { sourceFile: outer.getSourceFile(), name: extended.name.getText() };
    return isFollowed(target, link, seen);
  });
}

const includesByLink = new WeakMap<Link, Includes>();

/** @noRailsEquivalent PERMANENT */
export function includesOf(link: Link): Includes {
  const cached = includesByLink.get(link);
  if (cached) return cached;
  const modules = new Map<string, Include[]>();
  const followed = new Map<ts.Node, Linked | undefined>();
  let isNamed = true;
  const targetOf = (base: ts.Expression): Linked | undefined => {
    const name = ts.isPropertyAccessExpression(base) ? base.name : base;
    if (!ts.isIdentifier(name)) return undefined;
    if (isImported(name)) return link(name);
    const { scope } = bindingOf(name) ?? {};
    if (name !== base || !scope || !ts.isSourceFile(scope)) return undefined;
    return { sourceFile: scope, name: name.text };
  };
  for (const { text, sourceFile } of link.sources.filter(({ text }) => /\binclude\(/.test(text))) {
    const hooks = hooksIn(sourceFile);
    const imports = importsOf(sourceFile);
    isNamed &&= !namesIn(nodesIn(sourceFile)).some((name) => {
      const [specifier, exported] = imports.get(name.text) ?? [];
      if (!specifier?.startsWith(".") || exported || isBinding(name)) return false;
      return !isUse(name);
    });
    const visit = (node: ts.Node): void => {
      node.forEachChild(visit);
      const include = text.startsWith("include", node.getStart()) ? readInclude(node) : undefined;
      if (!include) return;
      const { base } = include;
      const follow = (includer?: Linked): void => {
        for (const module of include.modules) followed.set(unwrapped(module), includer);
      };
      const isIn = (expressions: readonly ts.Expression[]): boolean =>
        expressions.includes(node as ts.Expression);
      const hook = hooks.find((h) => h.receiver === base.getText() && isIn(h.expressions));
      if (hook) return follow(hook);
      const block = base.kind === ts.SyntaxKind.ThisKeyword ? staticBlockOf(node) : undefined;
      if (block) return isIn(expressionsOf(block)) ? follow() : undefined;
      const target = targetOf(base);
      if (!target) return;
      const isClass = declarationsOf(target).some(ts.isClassDeclaration);
      follow(isClass ? undefined : target);
      const { parent } = node;
      const isCertain = ts.isExpressionStatement(parent) && ts.isSourceFile(parent.parent);
      const isOwn = target.sourceFile.fileName === sourceFile.fileName;
      const at = isOwn && isCertain ? node.pos : Infinity;
      const added = include.modules.map((module) => ({ module, at, isCertain }));
      const key = keyOf(target);
      modules.set(key, [...(modules.get(key) ?? []), ...added]);
    };
    visit(sourceFile);
  }
  const includes = { modules, followed, isNamed };
  includesByLink.set(link, includes);
  return includes;
}

function exportedName(sourceFile: ts.SourceFile, name: string): string | undefined {
  for (const declared of declarationsOf({ sourceFile, name })) {
    const { modifiers } = declared as Partial<ts.ClassDeclaration>;
    const words = modifiers?.map((modifier) => modifier.getText()) ?? [];
    if (words.includes("default")) return "default";
    if (words.includes("export")) return name;
  }
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      if (statement.expression.getText() === name) return "default";
    }
    if (!ts.isExportDeclaration(statement) || statement.moduleSpecifier) continue;
    const { elements = [] } = (statement.exportClause ?? {}) as Partial<ts.NamedExports>;
    const element = elements.find(
      (element) => (element.propertyName ?? element.name).text === name,
    );
    if (element && ts.isIdentifier(element.name)) return element.name.text;
  }
  return undefined;
}

function isImportQualifier(name: ts.Node): boolean {
  let node = name;
  while (node.parent.kind === ts.SyntaxKind.QualifiedName) node = node.parent;
  return ts.isImportTypeNode(node.parent) && node.parent.qualifier === node;
}

function qualifiedType(type: ts.Node, fileName: string): string {
  const sourceFile = type.getSourceFile();
  let text = type.getText();
  if (sourceFile.fileName === fileName) return text;
  const imports = importsOf(sourceFile);
  const nodes = nodesIn(type);
  const names = namesIn(nodes);
  const own = names.filter(({ parent }) => parent.kind === ts.SyntaxKind.TypeParameter);
  for (let node = type; node; node = node.parent) {
    const { typeParameters } = node as Partial<ts.FunctionDeclaration>;
    own.push(...(typeParameters?.map(({ name }) => name) ?? []));
  }
  const rebased = (from: string): string =>
    /^[./]/.test(from)
      ? computeRelativeImport(fileName, File.expandPath(from, File.dirname(sourceFile.fileName)))
      : from;
  const edits: [node: ts.Node, text: string][] = [];
  for (const node of nodes.filter(ts.isImportTypeNode)) {
    const literal = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
    if (!literal || !ts.isStringLiteralLikeNode(literal)) return "unknown";
    edits.push([literal, JSON.stringify(rebased(literal.text))]);
  }
  for (const name of names) {
    if (isBinding(name) || isImportQualifier(name)) continue;
    if (own.some(({ text }) => text === name.text)) continue;
    const isDeclared = declarationsOf({ sourceFile, name: name.text }).length > 0;
    if (!isDeclared && !imports.has(name.text)) continue;
    const local = exportedName(sourceFile, name.text);
    const [from, exported] =
      imports.get(name.text) ?? (local === undefined ? [] : [sourceFile.fileName, local]);
    if (!from) return "unknown";
    edits.push([name, `import(${JSON.stringify(rebased(from))})${exported ? `.${exported}` : ""}`]);
  }
  for (const [node, edited] of edits.sort(([a], [b]) => b.pos - a.pos)) {
    const at = node.getStart() - type.getStart();
    text = text.slice(0, at) + edited + text.slice(node.end - type.getStart());
  }
  return text;
}

function readList(node: ts.Expression, receiver: string): ts.Expression | undefined {
  if (!ts.isBinaryExpression(node) || node.operatorToken.kind !== ts.SyntaxKind.EqualsToken)
    return undefined;
  const list = unwrapped(node.left);
  if (!isSkipList(list) || unwrapped(list.expression).getText() !== receiver) return undefined;
  return node.right;
}

/** @noRailsEquivalent PERMANENT */
export function isIncludedList(node: ts.Node, link: Link | undefined): boolean {
  return hooksIn(node.getSourceFile()).some(
    ({ sourceFile, name, receiver, expressions }) =>
      expressions.some((expression) => expression === node && readList(expression, receiver)) &&
      (!link || isFollowed({ sourceFile, name }, link)),
  );
}

/** @noRailsEquivalent PERMANENT */
export function readIncludedCalls(
  cls: ts.ClassDeclaration,
  link: Link,
): { calls: RuntimeCall[]; lists: IncludedList[] } {
  const calls: RuntimeCall[] = [];
  const lists: IncludedList[] = [];
  const { fileName } = cls.getSourceFile();
  const seen = new Set<string>();
  const includeAll = (key: string, from?: Omit<Include, "module">): void =>
    includesOf(link)
      .modules.get(key)
      ?.forEach(({ module, at, isCertain }) =>
        include(module, from?.at ?? at, (from?.isCertain ?? true) && isCertain),
      );
  const include = (module: ts.Expression, at: number, isCertain = true): void => {
    const linked = linkedModule(module, link);
    const key = linked && keyOf(linked);
    if (key === undefined || seen.has(key)) return;
    seen.add(key);
    includeAll(key, { at, isCertain });
    for (const { receiver, expressions } of hooksIn(linked!.sourceFile).filter(
      (hook) => hook.key === key,
    )) {
      for (const expression of expressions) {
        const nested = readInclude(expression);
        if (nested?.base.getText() === receiver)
          for (const module of nested.modules) include(module, at, isCertain);
        const value = readList(expression, receiver);
        if (value) lists.push({ at, receiver, value: isCertain ? value : undefined });
        const call = readCall(expression, receiver, (type) => qualifiedType(type, fileName));
        if (call) calls.push(call);
      }
    }
  };
  for (const { body } of cls.members.filter(ts.isClassStaticBlockDeclaration)) {
    for (const expression of expressionsOf(body)) {
      const nested = readInclude(expression);
      if (nested?.base.kind === ts.SyntaxKind.ThisKeyword)
        for (const module of nested.modules) include(module, expression.pos);
    }
  }
  includeAll(`${fileName}#${lastName(cls) ?? ""}`);
  return { calls, lists };
}
