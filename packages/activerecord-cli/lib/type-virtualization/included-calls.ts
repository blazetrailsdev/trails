import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";
import { computeRelativeImport } from "./auto-import.js";
import { bySource } from "./by-source.js";
import {
  bindingOf,
  declarationsOf,
  importsOf,
  isImported,
  type Link,
  type Linked,
} from "./module-links.js";
import {
  isBinding,
  isSkipList,
  lastName,
  namesIn,
  nodesIn,
  readCall,
  staticClass,
  unwrapped,
  type RuntimeCall,
} from "./walker.js";

interface Hook {
  key: string;
  receiver: string;
  expressions: ts.Expression[];
}

/** @noRailsEquivalent PERMANENT */
export interface IncludedList {
  at: number;
  receiver: string;
  value: ts.Expression;
}

interface Include {
  module: ts.Expression;
  at: number;
}

interface Includes {
  modules: ReadonlyMap<string, readonly Include[]>;
  unread: ReadonlySet<string>;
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
    hooks.push({
      key: keyOf({ sourceFile, name: concern.getText() }),
      receiver: "this",
      expressions: expressionsOf(body),
    });
  }
  return hooks;
});

const includesByLink = new WeakMap<Link, Includes>();

/** @noRailsEquivalent PERMANENT */
export function includesOf(link: Link): Includes {
  const cached = includesByLink.get(link);
  if (cached) return cached;
  const modules = new Map<string, Include[]>();
  const unread = new Set<string>();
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
    const visit = (node: ts.Node): void => {
      node.forEachChild(visit);
      const include = text.startsWith("include", node.getStart()) ? readInclude(node) : undefined;
      if (!include) return;
      const { base } = include;
      const isHook = hooks.some(
        ({ receiver, expressions }) =>
          receiver === base.getText() && expressions.includes(node as ts.Expression),
      );
      if (isHook || (base.kind === ts.SyntaxKind.ThisKeyword && staticClass(base))) return;
      const target = targetOf(base);
      const key = target && keyOf(target);
      if (key === undefined) {
        for (const module of include.modules) {
          const linked = linkedModule(module, link);
          if (linked) unread.add(keyOf(linked));
        }
      } else {
        const isOwn = target?.sourceFile.fileName === sourceFile.fileName;
        const at = isOwn ? node.pos : Infinity;
        const added = include.modules.map((module) => ({ module, at }));
        modules.set(key, [...(modules.get(key) ?? []), ...added]);
      }
    };
    visit(sourceFile);
  }
  const includes = { modules, unread };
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
    ({ key, receiver, expressions }) =>
      expressions.some((expression) => expression === node && readList(expression, receiver)) &&
      !(link && includesOf(link).unread.has(key)),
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
  const includeAll = (key: string, from?: number): void =>
    includesOf(link)
      .modules.get(key)
      ?.forEach(({ module, at }) => include(module, from ?? at));
  const include = (module: ts.Expression, at: number): void => {
    const linked = linkedModule(module, link);
    const key = linked && keyOf(linked);
    if (key === undefined || seen.has(key)) return;
    seen.add(key);
    includeAll(key, at);
    for (const { receiver, expressions } of hooksIn(linked!.sourceFile).filter(
      (hook) => hook.key === key,
    )) {
      for (const expression of expressions) {
        const nested = readInclude(expression);
        if (nested?.base.getText() === receiver)
          for (const module of nested.modules) include(module, at);
        const value = readList(expression, receiver);
        if (value) lists.push({ at, receiver, value });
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
