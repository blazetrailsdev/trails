import * as ts from "./ts-ast.js";
import { File } from "@blazetrails/ruby-compat/file";
import { computeRelativeImport } from "./auto-import.js";
import { bySource } from "./by-source.js";
import {
  ancestorsOf,
  assignmentsTo,
  bindingOf,
  classOf,
  declarationsOf,
  holderOf,
  importsOf,
  isImported,
  isShadowed,
  ownerOf,
  scopeOf,
  usersOf,
  type Link,
  type Linked,
} from "./module-links.js";
import { readIncludeCall } from "./model-macros.js";
import {
  accessName,
  isAccess,
  isBinding,
  isMemberName,
  isSkipList,
  isWrapped,
  isWritten,
  lastName,
  namesIn,
  nodesIn,
  readCall,
  unwrapped,
  wrapping,
  type RuntimeCall,
} from "./walker.js";

interface Hook {
  key: string;
  receiver: string;
  body: ts.Node | undefined;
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

const PACKAGE = /^(@[\w-][\w.-]*\/)?[\w-]/;

function packageModules(
  module: ts.Expression,
  link: Link,
  members: readonly string[] = [],
  seen = new Set<string>(),
): string[] {
  const names = [...members];
  let node = unwrapped(module);
  for (; ts.isPropertyAccessExpression(node); node = unwrapped(node.expression))
    names.unshift(node.name.text);
  if (!ts.isIdentifier(node) || isShadowed(node)) return [];
  return declaredModules(node.getSourceFile(), [node.text, ...names], link, seen);
}

function pathIn(binding: ts.Node, name: string): string[] | undefined {
  if (binding.getText() === name) return [];
  if (ts.SyntaxKind[binding.kind] !== "ObjectBindingPattern") return undefined;
  for (const element of (binding as ts.ObjectBindingPattern).elements) {
    const path = element.name && !element.dotDotDotToken && pathIn(element.name, name);
    const taken = element.propertyName ?? element.name;
    if (path) return ts.isIdentifier(taken!) ? [taken.text, ...path] : undefined;
  }
  return undefined;
}

function declaredModules(
  sourceFile: ts.SourceFile,
  [name, ...members]: readonly string[],
  link: Link,
  seen: Set<string>,
): string[] {
  const [specifier, exported] = importsOf(sourceFile).get(name) ?? [];
  const imported = sourceFile.statements
    .filter(ts.isImportDeclaration)
    .find(({ moduleSpecifier }) => (moduleSpecifier as ts.StringLiteral).text === specifier);
  if (imported) {
    const names = exported === undefined ? members : [exported, ...members];
    return exportedModules(imported.moduleSpecifier, names, link, seen);
  }
  const key = `${sourceFile.fileName}#const ${name}`;
  if (seen.has(key)) return [];
  seen.add(key);
  return declarationsOf({ sourceFile, name })
    .filter(ts.isVariableStatement)
    .filter(({ declarationList }) => declarationList.getText().startsWith("const"))
    .flatMap(({ declarationList }) => declarationList.declarations)
    .flatMap(({ name: binding, initializer }) => {
      const path = initializer && pathIn(binding, name);
      return path ? packageModules(initializer, link, [...path, ...members], seen) : [];
    });
}

function exportedModules(
  specifier: ts.Expression,
  names: readonly string[],
  link: Link,
  seen: Set<string>,
): string[] {
  const { text } = specifier as ts.StringLiteral;
  const packaged = PACKAGE.test(text) ? [`${text}#${names.join(".")}`] : [];
  const sourceFile = link.sourceOf(specifier);
  const key = `${sourceFile?.fileName}#${names.join(".")}`;
  const [name, ...members] = names;
  if (!sourceFile || name === undefined || seen.has(key)) return packaged;
  seen.add(key);
  const stars: ts.Expression[] = [];
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement) && name === "default") {
      const assigned = `${sourceFile.fileName}#export default`;
      if (seen.has(assigned)) return packaged;
      seen.add(assigned);
      return [...packaged, ...packageModules(statement.expression, link, members, seen)];
    }
    if (!ts.isExportDeclaration(statement)) continue;
    const { exportClause, moduleSpecifier } = statement;
    const { elements } = (exportClause ?? {}) as Partial<ts.NamedExports>;
    const { name: spaced } = (exportClause ?? {}) as Partial<ts.NamespaceExport>;
    if (!exportClause) stars.push(moduleSpecifier!);
    else if (spaced?.text === name)
      return [...packaged, ...exportedModules(moduleSpecifier!, members, link, seen)];
    else {
      const element = elements?.find((element) => element.name.text === name);
      if (!element) continue;
      const exported = [(element.propertyName ?? element.name).text, ...members];
      const found = moduleSpecifier
        ? exportedModules(moduleSpecifier, exported, link, seen)
        : declaredModules(sourceFile, exported, link, seen);
      return [...packaged, ...found];
    }
  }
  if (exportedName(sourceFile, name) === name)
    return [...packaged, ...declaredModules(sourceFile, names, link, seen)];
  const starred = name === "default" ? [] : stars;
  return [...packaged, ...starred.flatMap((from) => exportedModules(from, names, link, seen))];
}

function expressionsOf(body: ts.Node | undefined): ts.Expression[] {
  if (!body) return [];
  if (!ts.isBlock(body)) return [unwrapped(body as ts.Expression)];
  return body.statements
    .filter(ts.isExpressionStatement)
    .map(({ expression }) => unwrapped(expression));
}

function exitOf(node: ts.Node | undefined): number {
  if (!node || /^(Return|Throw)/.test(ts.SyntaxKind[node.kind])) return node?.pos ?? Infinity;
  const exits: number[] = [];
  node.forEachChild((child) => {
    if (!(child as Partial<ts.FunctionDeclaration>).parameters) exits.push(exitOf(child));
  });
  return Math.min(...exits);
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
        body,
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
      body,
    });
  }
  return hooks;
});

const includesByLink = new WeakMap<Link, ReadonlyMap<string, readonly Include[]>>();

/** @noRailsEquivalent PERMANENT */
export function includesOf(link: Link): ReadonlyMap<string, readonly Include[]> {
  const cached = includesByLink.get(link);
  if (cached) return cached;
  const modules = new Map<string, Include[]>();
  const targetOf = (base: ts.Expression): Linked | undefined => {
    const name = ts.isPropertyAccessExpression(base) ? base.name : base;
    if (!ts.isIdentifier(name)) return undefined;
    if (isImported(name)) return link(name);
    const binding = bindingOf(name);
    if (name !== base || !binding || !ts.isSourceFile(scopeOf(binding))) return undefined;
    return { sourceFile: name.getSourceFile(), name: name.text };
  };
  for (const { text, sourceFile } of link.sources.filter(({ text }) => /\binclude\(/.test(text))) {
    const visit = (node: ts.Node): void => {
      node.forEachChild(visit);
      const include = text.startsWith("include", node.getStart()) ? readInclude(node) : undefined;
      const target = include && targetOf(include.base);
      if (!target) return;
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
  includesByLink.set(link, modules);
  return modules;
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

/** @noRailsEquivalent PERMANENT */
export function qualifiedType(
  type: ts.Node,
  fileName: string,
  rename?: (name: ts.Identifier) => string | undefined,
): string {
  const sourceFile = type.getSourceFile();
  let text = type.getText();
  const isSame = sourceFile.fileName === fileName;
  if (isSame && !rename) return text;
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
  for (const node of isSame ? [] : nodes.filter(ts.isImportTypeNode)) {
    const literal = ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
    if (!literal || !ts.isStringLiteralLikeNode(literal)) return "unknown";
    edits.push([literal, JSON.stringify(rebased(literal.text))]);
  }
  for (const name of names) {
    const renamed = rename?.(name);
    if (renamed) edits.push([name, renamed]);
    if (renamed || isSame || isBinding(name) || isImportQualifier(name)) continue;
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

function listsOf(key: string, link: Link): IncludedList[] {
  const [fileName, name] = key.split(/#(?=[^#]*$)/);
  const { sourceFile } = link.sources.find((source) => source.fileName === fileName) ?? {};
  const declared = sourceFile ? declarationsOf({ sourceFile, name }) : [];
  return declared
    .filter(ts.isClassDeclaration)
    .flatMap((cls) => readIncludedCalls(cls, link).lists);
}

/** @noRailsEquivalent PERMANENT */
export function isIncludedList(value: ts.Node | undefined, key: string, link: Link): boolean {
  const at = (node: ts.Node): string => `${node.getSourceFile().fileName}#${node.pos}`;
  return !!value && listsOf(key, link).some((list) => list.value && at(list.value) === at(value));
}

const includersIn = bySource((link: Link) => {
  const includers = new Map<ts.Node, string>();
  const add = (module: ts.Expression, includer: string): void => {
    const node = unwrapped(module);
    includers.set(ts.isPropertyAccessExpression(node) ? node.name : node, includer);
  };
  for (const [key, includes] of includesOf(link))
    for (const { module } of includes) add(module, key);
  const addAll = (body: ts.Node | undefined, receiver: string, key: string): void => {
    for (const nested of expressionsOf(body).map(readInclude))
      if (nested?.base.getText() === receiver)
        for (const module of nested.modules) add(module, key);
  };
  for (const { sourceFile, fileName, text } of link.sources) {
    if (!/\binclude\(/.test(text)) continue;
    for (const { key, receiver, body } of hooksIn(sourceFile)) addAll(body, receiver, key);
    for (const cls of nodesIn(sourceFile).filter(ts.isClassDeclaration))
      for (const { body } of cls.members.filter(ts.isClassStaticBlockDeclaration))
        addAll(body, "this", `${fileName}#${lastName(cls) ?? ""}`);
  }
  return includers;
});

function isHeldRequire(node: ts.Identifier | ts.StringLiteral): boolean {
  if (node.text !== "require") return false;
  const { parent } = node;
  const isModule = /^(module|globalThis)$/.test(holderOf(node)?.getText() ?? "");
  if (ts.SyntaxKind[parent.kind] === "ImportSpecifier") return false;
  if (!isModule) {
    if (!ts.isIdentifier(node) || isMemberName(node) || isBinding(node)) return false;
    const { propertyName, label, left } = parent as Partial<
      ts.ExportSpecifier & ts.LabeledStatement & ts.QualifiedName
    >;
    if (propertyName && propertyName !== node) return false;
    if (label === node || (parent.kind === ts.SyntaxKind.QualifiedName && left === node))
      return false;
    const clause = parent.parent?.parent as ts.Node | undefined;
    if (clause && ts.isExportDeclaration(clause) && clause.moduleSpecifier) return false;
    if (!bindingOf(node) && importsOf(node.getSourceFile()).has("require")) return false;
  }
  if (isModule && parent.kind === ts.SyntaxKind.BindingElement)
    return !!(parent as ts.BindingElement).propertyName;
  const binding = isModule ? undefined : bindingOf(node as ts.Identifier);
  let declared: ts.Node | undefined = binding;
  while (declared && !(declared.parent as Partial<ts.Block>).statements) declared = declared.parent;
  if (binding && !/^(export\s+)?declare\b/.test(declared!.getText())) {
    const { initializer } = ownerOf(binding) as Partial<ts.VariableDeclaration>;
    const values = [initializer, ...assignmentsTo(binding).map(({ value }) => value)];
    if (!values.some((value) => /\bcreateRequire\(|^module$/.test(value?.getText() ?? "")))
      return false;
  }
  const use = wrapping(isModule ? parent : node);
  const { expression } = use.parent as Partial<ts.CallExpression>;
  if (ts.isCallExpression(use.parent) && expression === use)
    return isWrapped(use) || !/^(require|[\w$]+\.require)$/.test(use.getText());
  if (isAccess(use.parent) && expression === use)
    return /^(bind|call|apply)$/.test(accessName(use.parent) ?? "");
  const { initializer, name } = use.parent as Partial<ts.VariableDeclaration>;
  const isPicked =
    ts.isBinaryExpression(use.parent) &&
    use.parent.right === use &&
    ts.isObjectLiteralExpression(use.parent.left);
  const isTarget = /^For/.test(ts.SyntaxKind[use.parent.kind]);
  const isPattern = isTarget || name?.kind === ts.SyntaxKind.ObjectBindingPattern;
  if (isPicked || (initializer === use && isPattern)) return false;
  return !isWritten(use) && !/^Type(Of|Query)/.test(ts.SyntaxKind[use.parent.kind]);
}

const loadedModules = bySource((link: Link) =>
  link.sources
    .filter(({ text }) => /\bimport\s*\(|\b(require|createRequire)\b|\*\s*as\b|["']#/.test(text))
    .flatMap(({ sourceFile }) => nodesIn(sourceFile))
    .flatMap((node): { module?: ts.Expression; clause?: string }[] => {
      if (ts.SyntaxKind[node.kind] === "ExternalModuleReference")
        return [{ module: (node as ts.ExternalModuleReference).expression }];
      if ((ts.isIdentifier(node) || ts.isStringLiteral(node)) && isHeldRequire(node)) return [{}];
      if ((ts.isIdentifier(node) || ts.isStringLiteral(node)) && node.text === "createRequire") {
        const { parent } = ts.isPropertyAccessExpression(node.parent) ? node.parent : node;
        return /^([\w$.]*\bcreateRequire\(|createRequire$)/.test(parent.getText()) ? [] : [{}];
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText();
        const isOwn = /^(require\b|[\w$.]*\bcreateRequire\()/.test(node.parent.getText());
        if (/\bcreateRequire$/.test(callee)) return isOwn ? [] : [{}];
        const isLoad = /^(import|require)$|\bcreateRequire\(|\.require$/.test(callee);
        return isLoad ? [{ module: node.arguments[0] }] : [];
      }
      if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) return [];
      const [clause, module] = [node.getText(), node.moduleSpecifier];
      const isMapped = /^["']#/.test(module?.getText() ?? "");
      if ((isMapped ? /\*/ : /\*\s*as\b/).test(clause)) return [{ module }];
      return isMapped
        ? [{ module, clause: clause.replace(/^import\s+(?=[\w$])/, "default ") }]
        : [];
    }),
);

const renamedExports = bySource((link: Link) =>
  link.sources
    .flatMap(({ sourceFile }) => sourceFile.statements.filter(ts.isExportDeclaration))
    .flatMap(({ exportClause }) => (exportClause as Partial<ts.NamedExports>)?.elements ?? [])
    .flatMap(({ propertyName, name }) => (propertyName ? [[propertyName.text, name.text]] : [])),
);

function isResolved(
  key: string,
  superKeys: ReadonlyMap<string, string>,
  link: Link,
  seen = new Set<string>(),
): boolean {
  if (superKeys.has(key) || seen.has(key)) return true;
  seen.add(key);
  const hash = key.lastIndexOf("#");
  const { sourceFile } = link.sources.find((source) => source.fileName === key.slice(0, hash))!;
  if (!hooksIn(sourceFile).some((hook) => hook.key === key)) return false;
  const declared = sourceFile.statements
    .filter(ts.isVariableStatement)
    .flatMap(({ declarationList: { declarations } }) => declarations.map((d) => d.name.getText()))
    .filter((name) => keyOf({ sourceFile, name }) === key);
  const names = new Set([key.slice(hash + 1), ...declared]);
  const isOwn = (name: string): boolean => names.has(name);
  const isUse = (name: ts.Identifier): boolean => {
    const binding = isOwn(name.text) && !isBinding(name) ? bindingOf(name) : undefined;
    return !!binding && ts.isSourceFile(scopeOf(binding));
  };
  const uses = [...names].flatMap((name) => usersOf({ sourceFile, name }, link));
  uses.push(...namesIn(nodesIn(sourceFile)).filter(isUse));
  const isKnown = (use: ts.Identifier): boolean => {
    const includer = includersIn(link).get(use);
    if (includer !== undefined) return isResolved(includer, superKeys, link, seen);
    const node = wrapping(holderOf(use) ? use.parent : use);
    const { parent } = node;
    if (/^(TypeQuery|ExportSpecifier|ExportAssignment)$/.test(ts.SyntaxKind[parent.kind]))
      return true;
    if (readInclude(parent)?.base === unwrapped(node as ts.Expression)) return true;
    const isConcern = ts.isCallExpression(parent) && extendedModule(parent) === use;
    const owner = isConcern ? wrapping(parent).parent : parent;
    if (ts.isPropertyAccessExpression(owner))
      return owner.name.text === "included" && ts.isExpressionStatement(owner.parent.parent);
    return isConcern && isOwn(lastName(owner) ?? "");
  };
  if (!uses.every(isKnown)) return false;
  const exported = new Set([...names, "default"]);
  for (const name of exported)
    for (const [from, to] of renamedExports(link)) if (from === name) exported.add(to);
  const nameIn = (texts: Iterable<string>): RegExp =>
    new RegExp(`(?<![\\w$])(${[...texts].join("|").replaceAll("$", "\\$")})(?![\\w$])`);
  const isLoaded = ({ module, clause }: { module?: ts.Expression; clause?: string }): boolean =>
    !module ||
    !ts.isStringLiteral(module) ||
    [...exported].some((text) => {
      const target = link({ text }, module);
      if (clause !== undefined) return !target && nameIn([text]).test(clause);
      const isImport = /^(import|export)\b/.test(module.parent.getText());
      return target ? keyOf(target) === key : (isImport ? /^#/ : /^[^a-z]/).test(module.text);
    });
  const inHeritage = new RegExp(`\\bextends\\b[^{;]*${nameIn(exported).source}`);
  return (
    !loadedModules(link).some(isLoaded) && !link.sources.some(({ text }) => inHeritage.test(text))
  );
}

function hookOf(value: ts.Node): string | undefined {
  const isRead = ({ receiver, body }: Hook): boolean =>
    expressionsOf(body).some((node) => readList(node, receiver)?.pos === value.pos);
  return hooksIn(value.getSourceFile()).find(isRead)?.key;
}

/** @noRailsEquivalent PERMANENT */
export function skipListFlags(
  writes: readonly { key: string; mutated: boolean; value?: ts.Node }[],
  superKeys: ReadonlyMap<string, string>,
  link: Link,
): Map<string, boolean> {
  const flags = new Map<string, boolean>();
  for (const { key, mutated, value } of writes) {
    const concern = value && !mutated ? hookOf(value) : undefined;
    if (concern !== undefined && isResolved(concern, superKeys, link)) continue;
    if (!isIncludedList(value, key, link)) flags.set(key, mutated || flags.get(key) === true);
    for (const model of superKeys.keys()) {
      let above = superKeys.get(model);
      while (above !== undefined && above !== key) above = superKeys.get(above);
      if (above === undefined || listsOf(model, link).length === 0) continue;
      if (!isIncludedList(value, model, link)) flags.set(model, flags.get(model) === true);
    }
  }
  return flags;
}

interface IncludedCalls {
  calls: RuntimeCall[];
  calledAt: Map<RuntimeCall, number>;
  lists: IncludedList[];
  modules: ReadonlySet<string>;
}

/** @noRailsEquivalent PERMANENT */
export function readIncludedCalls(
  cls: ts.ClassDeclaration,
  link: Link,
  ancestors: (cls: ts.ClassDeclaration, link: Link) => Iterable<ts.Node> = ancestorsOf,
): IncludedCalls {
  const calls: RuntimeCall[] = [];
  const calledAt = new Map<RuntimeCall, number>();
  const lists: IncludedList[] = [];
  const { fileName } = cls.getSourceFile();
  const seen = new Set<string>();
  const includeAll = (key: string, from?: Omit<Include, "module">): void =>
    includesOf(link)
      .get(key)
      ?.forEach(({ module, at, isCertain }) => {
        const isKnown = isCertain && (!from || (from.isCertain && at !== Infinity));
        include(module, from?.at ?? at, isKnown);
      });
  const isInherited = (module: string): boolean =>
    [...ancestors(cls, link)]
      .filter(ts.isClassDeclaration)
      .filter((ancestor) => ancestor !== cls)
      .some((ancestor) => readIncludedCalls(ancestor, link, () => []).modules.has(module));
  const include = (module: ts.Expression, at: number, isCertain: boolean): void => {
    for (const constant of packageModules(module, link)) {
      if (seen.has(constant)) continue;
      const call = readIncludeCall(constant);
      calls.push(call);
      calledAt.set(call, at);
      seen.add(constant);
    }
    const linked = linkedModule(module, link);
    const key = linked && keyOf(linked);
    const hooks = linked ? hooksIn(linked.sourceFile).filter((hook) => hook.key === key) : [];
    if (key === undefined || seen.has(key)) return;
    seen.add(key);
    if (hooks.some(({ receiver }) => receiver === "this") && isInherited(key)) at = -Infinity;
    includeAll(key, { at, isCertain });
    for (const { receiver, body } of hooks) {
      for (const expression of expressionsOf(body)) {
        const nested = readInclude(expression);
        const isReached = isCertain && expression.pos < exitOf(body);
        if (nested?.base.getText() === receiver)
          for (const module of nested.modules) include(module, at, isReached);
        const value = readList(expression, receiver);
        if (value) lists.push({ at, receiver, value: isReached ? value : undefined });
        const call = readCall(
          expression,
          (name) => classOf(name, link),
          receiver,
          (type, rename) => qualifiedType(type, fileName, rename),
        );
        if (!call) continue;
        calls.push(call);
        calledAt.set(call, at);
      }
    }
  };
  for (const { body } of cls.members.filter(ts.isClassStaticBlockDeclaration)) {
    for (const expression of expressionsOf(body)) {
      const nested = readInclude(expression);
      if (nested?.base.kind === ts.SyntaxKind.ThisKeyword)
        for (const module of nested.modules) include(module, expression.pos, true);
    }
  }
  includeAll(`${fileName}#${lastName(cls) ?? ""}`);
  const isExact =
    lists.every(({ value }) => value) && lists.filter(({ at }) => at === Infinity).length < 2;
  return {
    calls,
    calledAt,
    lists: isExact ? lists : lists.map((list) => ({ ...list, value: undefined })),
    modules: seen,
  };
}
