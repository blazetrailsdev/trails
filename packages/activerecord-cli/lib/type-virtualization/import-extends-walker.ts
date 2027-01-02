import type ts from "typescript-5";
import * as ast from "./ts-ast.js";
import {
  lastName,
  namesIn,
  nodesIn,
  readSkipListWrites,
  SKIP_LIST,
  staticClass,
  unwrapped,
  WRITES_SKIP_LIST,
  writtenIn,
} from "./walker.js";
import { skipListFlags } from "./included-calls.js";
import { classKey, isExportedName } from "./transitive-extends-walker.js";
import {
  assignmentsTo,
  bindingOf,
  boundTo,
  importsOf,
  isImported,
  isLoaded,
  isLoadedValue,
  namespaceOf,
  ownerOf,
  type Link,
  type Linked,
} from "./module-links.js";

type Ref = readonly [specifier: string, name: string];
type Parent = readonly [local: string, member?: string];
interface Module {
  classes: readonly (readonly [name: string, parent: Parent, top: boolean])[];
  imports: ReadonlyMap<string, Ref>;
  exports: ReadonlyMap<string, Ref | string>;
  stars: readonly string[];
}
const SCRIPT = /\.[cm]?tsx?$/u;

function isSource(p: string): boolean {
  return SCRIPT.test(p) && !p.endsWith(".d.ts") && !p.includes("/node_modules/");
}

const FRAMEWORK = /^@blazetrails\/(activerecord|actionmailer)(?:\/|$)/u;
const ACTIVE_RECORD_BASE = "@blazetrails/activerecord#Base";
const ACTION_MAILER_BASE = "@blazetrails/actionmailer#Base";
const NAMESPACES: Record<string, string> = {
  activerecord: "ActiveRecord",
  actionmailer: "ActionMailer",
};
const FRAMEWORK_NAMESPACE = /^@blazetrails\/\w+#(?:ActiveRecord|ActionMailer)$/u;
const STAR = "*";

function readModule(typescript: typeof ts, fileName: string, text: string): Module {
  const sf = typescript.createSourceFile(fileName, text, typescript.ScriptTarget.Latest, false);
  const classes: [string, Parent, boolean][] = [];
  const imports = new Map<string, Ref>();
  const exports = new Map<string, Ref | string>();
  const stars: string[] = [];
  const has = (node: ts.ClassDeclaration, kind: ts.SyntaxKind): boolean =>
    node.modifiers?.some((m) => m.kind === kind) ?? false;
  const visit = (node: ts.Node, top: boolean): void => {
    if (typescript.isClassDeclaration(node) && node.name !== undefined) {
      for (const clause of node.heritageClauses ?? []) {
        if (clause.token !== typescript.SyntaxKind.ExtendsKeyword) continue;
        const expr = clause.types[0]?.expression;
        if (expr === undefined) continue;
        if (typescript.isIdentifier(expr)) classes.push([node.name.text, [expr.text], top]);
        else if (
          typescript.isPropertyAccessExpression(expr) &&
          typescript.isIdentifier(expr.expression)
        ) {
          classes.push([node.name.text, [expr.expression.text, expr.name.text], top]);
        }
      }
    }
    typescript.forEachChild(node, (child) => visit(child, false));
  };
  for (const statement of sf.statements) {
    if (
      typescript.isImportDeclaration(statement) &&
      typescript.isStringLiteral(statement.moduleSpecifier)
    ) {
      const specifier = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      const bindings = clause?.namedBindings;
      if (clause?.name !== undefined) imports.set(clause.name.text, [specifier, "default"]);
      if (bindings !== undefined && typescript.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          imports.set(el.name.text, [specifier, (el.propertyName ?? el.name).text]);
        }
      } else if (bindings !== undefined) imports.set(bindings.name.text, [specifier, STAR]);
    } else if (typescript.isExportDeclaration(statement)) {
      const from = statement.moduleSpecifier;
      const specifier = from !== undefined && typescript.isStringLiteral(from) ? from.text : null;
      const clause = statement.exportClause;
      if (clause === undefined) {
        if (specifier !== null) stars.push(specifier);
      } else if (typescript.isNamedExports(clause)) {
        for (const el of clause.elements) {
          const local = (el.propertyName ?? el.name).text;
          exports.set(el.name.text, specifier === null ? local : [specifier, local]);
        }
      } else if (specifier !== null) exports.set(clause.name.text, [specifier, STAR]);
    } else if (typescript.isExportAssignment(statement) && statement.isExportEquals !== true) {
      const local = ast.withTypeScript(typescript, () => {
        const value = unwrapped(statement.expression);
        return typescript.isIdentifier(value) ? value.text : "default";
      });
      exports.set("default", local);
    } else if (
      typescript.isClassDeclaration(statement) &&
      statement.name !== undefined &&
      has(statement, typescript.SyntaxKind.ExportKeyword)
    ) {
      const name = statement.name.text;
      exports.set(has(statement, typescript.SyntaxKind.DefaultKeyword) ? "default" : name, name);
    } else if (has(statement as ts.ClassDeclaration, typescript.SyntaxKind.ExportKeyword)) {
      const { name } = statement as Partial<ts.FunctionDeclaration>;
      const declared = typescript.isVariableStatement(statement)
        ? statement.declarationList.declarations.map((declaration) => declaration.name)
        : [name];
      const isDefault = has(statement as ts.ClassDeclaration, typescript.SyntaxKind.DefaultKeyword);
      if (isDefault) exports.set("default", "default");
      for (const local of declared)
        if (local && typescript.isIdentifier(local))
          exports.set(isDefault ? "default" : local.text, local.text);
    }
    visit(statement, true);
  }
  return { classes, imports, exports, stars };
}

function locate(
  files: ReadonlyMap<string, string>,
  from: string,
  specifier: string,
): string | undefined {
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  const target = parts.join("/");
  const stem = target.replace(/\.[cm]?jsx?$/u, "");
  return [target, ...["ts", "tsx", "mts", "cts"].map((ext) => `${stem}.${ext}`)]
    .concat(`${target}/index.ts`, `${target}/index.tsx`)
    .find((candidate) => isSource(candidate) && files.has(candidate));
}

/** @noRailsEquivalent PERMANENT */
export type Paths = Readonly<Record<string, readonly string[]>>;

function aliased(files: ReadonlyMap<string, string>, paths: Paths, specifier: string) {
  const matched = Object.keys(paths).flatMap((pattern) => {
    const [prefix, suffix = ""] = pattern.split("*");
    const taken = specifier.slice(prefix.length, specifier.length - suffix.length);
    const isWild = pattern.includes("*") && specifier === prefix + taken + suffix;
    const rank = isWild ? prefix.length : Infinity;
    return isWild || pattern === specifier ? [{ to: paths[pattern], taken, rank }] : [];
  });
  const [{ to, taken } = { to: [], taken: "" }] = matched.sort((a, b) => b.rank - a.rank);
  return to.flatMap((path) => locate(files, "/", path.replace("*", () => taken).slice(1)) ?? [])[0];
}

/** @noRailsEquivalent PERMANENT */
export type Subpaths = Readonly<Record<string, Paths>>;

function subpathsAt(subpaths: Subpaths, from: string): Paths {
  let dir = from;
  while (dir.includes("/")) {
    dir = dir.slice(0, dir.lastIndexOf("/"));
    if (Object.hasOwn(subpaths, dir)) return subpaths[dir];
  }
  return {};
}

function parentsOf(
  files: ReadonlyMap<string, string>,
  paths: Paths,
  subpaths: Subpaths,
  modules: ReadonlyMap<string, Module>,
): (path: string, parent: Parent, specifier?: string) => string | undefined {
  const exported = (path: string, name: string, seen: Set<string>): string | undefined => {
    const id = `${path}#${name}`;
    const mod = modules.get(path);
    if (mod === undefined || seen.has(id)) return undefined;
    seen.add(id);
    const found = mod.exports.get(name);
    if (typeof found === "string") return bound(path, found, seen);
    if (found !== undefined) return referenced(path, found, undefined, seen);
    if (name === "default") return undefined;
    for (const specifier of mod.stars) {
      const via = referenced(path, [specifier, name], undefined, seen);
      if (via !== undefined) return via;
    }
    return undefined;
  };
  const referenced = (
    path: string,
    [specifier, name]: Ref,
    unresolved: string | undefined,
    seen: Set<string>,
  ): string | undefined => {
    const framework = FRAMEWORK.exec(specifier)?.[1];
    if (framework !== undefined) {
      if (name === "Base") return `@blazetrails/${framework}#Base`;
      return name === NAMESPACES[framework] || name === STAR
        ? `@blazetrails/${framework}#${NAMESPACES[framework]}`
        : undefined;
    }
    if (specifier.startsWith("@blazetrails/")) return undefined;
    const target = specifier.startsWith(".")
      ? locate(files, path, specifier)
      : specifier.startsWith("#")
        ? (aliased(files, subpathsAt(subpaths, path), specifier) ??
          aliased(files, paths, specifier))
        : aliased(files, paths, specifier);
    if (target === undefined) return unresolved === undefined ? undefined : `#${unresolved}`;
    return name === STAR ? `${target}#${STAR}` : exported(target, name, seen);
  };
  const bound = (path: string, local: string, seen: Set<string>): string | undefined => {
    const ref = modules.get(path)?.imports.get(local);
    if (ref === undefined) return `${path}#${local}`;
    return referenced(path, ref, ref[1] === "default" || ref[1] === STAR ? local : ref[1], seen);
  };
  return (path, [local, member], specifier) => {
    const target =
      specifier === undefined
        ? bound(path, local, new Set())
        : referenced(path, [specifier, STAR], undefined, new Set());
    if (member === undefined || target === undefined) return target;
    if (FRAMEWORK_NAMESPACE.test(target))
      return member === "Base" ? target.replace(/#.*$/u, "#Base") : undefined;
    if (target.endsWith(`#${STAR}`)) return exported(target.slice(0, -2), member, new Set());
    return `#${member}`;
  };
}

export type ModuleCache = Map<
  string,
  { text: string; module: Module; sourceFile?: ast.SourceFile }
>;

export interface ImportWalkerResult {
  superKeys: Map<string, string>;
  modelRegistry: Set<string>;
  defaultModels: Set<string>;
  renamedModels: Map<string, string>;
  modelFiles: Set<string>;
  mailerKeys: Set<string>;
  skipListWrites: Map<string, boolean>;
  link: Link;
}

/** @noRailsEquivalent PERMANENT */
export function collectImportedBaseDescendants(
  typescript: typeof ts,
  files: ReadonlyMap<string, string>,
  cache: ModuleCache = new Map(),
  paths: Paths = {},
  subpaths: Subpaths = {},
): ImportWalkerResult {
  for (const p of cache.keys()) if (!files.has(p)) cache.delete(p);
  const modules = new Map<string, Module>();
  for (const p of [...files.keys()].sort()) {
    if (!isSource(p)) continue;
    const text = files.get(p)!;
    let cached = cache.get(p);
    if (cached?.text !== text) {
      cached = { text, module: readModule(typescript, p, text) };
      cache.set(p, cached);
    }
    modules.set(p, cached.module);
  }
  const parentOf = parentsOf(files, paths, subpaths, modules);
  const pending = new Set<readonly [key: string, parent: string, path: string, top: boolean]>();
  for (const [p, mod] of modules) {
    for (const [name, parent, top] of mod.classes) {
      const resolved = parentOf(p, parent);
      if (resolved !== undefined) pending.add([name, resolved, p, top]);
    }
  }
  const names = new Map([
    [ACTIVE_RECORD_BASE, ACTIVE_RECORD_BASE],
    [ACTION_MAILER_BASE, ACTION_MAILER_BASE],
  ]);
  const mailerKeys = new Set<string>();
  const superKeys = new Map<string, string>();
  const byName = new Map<string, string>();
  const ambiguous = new Set<string>();
  const modelRegistry = new Set<string>();
  const defaultModels = new Set<string>();
  const renamedModels = new Map<string, string>();
  const modelFiles = new Set<string>();
  for (let grew = true; grew;) {
    grew = false;
    for (const entry of pending) {
      const [name, parent, p, top] = entry;
      const superKey = names.get(parent);
      if (superKey === undefined) continue;
      pending.delete(entry);
      const key = `${p}#${name}`;
      names.set(key, key);
      if (names.has(`#${name}`)) ambiguous.add(`#${name}`);
      else names.set(`#${name}`, key);
      if (superKey === ACTION_MAILER_BASE || mailerKeys.has(superKey)) {
        mailerKeys.add(key);
        grew = true;
        continue;
      }
      superKeys.set(key, superKey);
      if (parent.startsWith("#")) byName.set(key, parent);
      if (top) {
        modelFiles.add(p);
        const { exports } = modules.get(p)!;
        const isDefault = exports.get("default") === name;
        if (isDefault) defaultModels.add(key);
        for (const [exported, local] of exports)
          if (local === name && exported !== name && isExportedName(exported))
            renamedModels.set(classKey(p, exported), key);
        if (isDefault || exports.get(name) === name) modelRegistry.add(key);
      }
      grew = true;
    }
  }
  for (const [key, parent] of byName) {
    if (ambiguous.has(parent)) superKeys.set(key, ACTIVE_RECORD_BASE);
  }
  const listWrites: { key: string; mutated: boolean; value?: ast.Node }[] = [];
  const sources = [...modules.keys()].map((fileName) => {
    const cached = cache.get(fileName)!;
    const { text } = cached;
    const parse = () => ast.tsParser().createSourceFile(fileName, text).sourceFile;
    return Object.defineProperty({ fileName, text } as Link["sources"][number], "sourceFile", {
      get: () => (cached.sourceFile ??= parse()),
    });
  });
  const findLinked = (
    name: Pick<ast.Identifier, "text">,
    from: ast.Node | undefined = namespaceOf(name as ast.Identifier),
  ): Linked | undefined => {
    const { fileName } = (from ?? (name as ast.Identifier)).getSourceFile();
    const specifier = from && ast.isStringLiteral(from) ? from.text : undefined;
    const path = from ? ([lastName(from)!, name.text] as const) : ([name.text] as const);
    const target = parentOf(fileName, path, specifier) ?? "";
    const hash = target.lastIndexOf("#");
    const source = sources.find((s) => s.fileName === target.slice(0, hash));
    return source && { sourceFile: source.sourceFile, name: target.slice(hash + 1) };
  };
  const modelKey = (receiver: ast.Node, seen = new Set<ast.Node>()): string | undefined => {
    const { fileName } = receiver.getSourceFile();
    const isThis = receiver.kind === ast.SyntaxKind.ThisKeyword;
    const bound = ast.isIdentifier(receiver) ? bindingOf(receiver) : undefined;
    const { propertyName } = (bound?.parent ?? {}) as Partial<ast.BindingElement>;
    const taken = ast.isPropertyAccessExpression(receiver) ? receiver.name : propertyName;
    const name = (taken ?? bound) as ast.Identifier | undefined;
    const linked = name && isImported(name) ? link(name) : undefined;
    if (linked) return names.get(`${linked.sourceFile.fileName}#${linked.name}`);
    if (ast.isPropertyAccessExpression(receiver) && !ast.isIdentifier(receiver.expression)) {
      const { text } = receiver.name;
      return isLoadedValue(receiver.expression, text) ? names.get(`#${text}`) : undefined;
    }
    const text = isThis ? staticClass(receiver)?.name?.text : receiver.getText();
    if (!text || !/^(?!super\b)[\w$]+(\.[\w$]+)?$/u.test(text)) return undefined;
    const source = bound && boundTo(bound);
    if (source && !seen.has(bound)) return modelKey(source, seen.add(bound));
    if (bound && !source && !seen.has(bound)) {
      for (const { taken, value } of assignmentsTo(bound)) {
        const isKnown = taken !== undefined && isLoadedValue(value, taken);
        const key = isKnown ? names.get(`#${taken}`) : modelKey(value, seen.add(bound));
        if (key !== undefined) return key;
      }
    }
    const root = isThis ? undefined : nodesIn(receiver).find(ast.isIdentifier);
    const local = root && bindingOf(root);
    if (local && !/^(Class|Module)D/.test(ast.SyntaxKind[local.parent.kind])) {
      const { type, initializer: held } = ownerOf(local) as Partial<ast.VariableDeclaration>;
      const holder = held && ast.isIdentifier(held) ? bindingOf(held) : undefined;
      const outer = holder && (ownerOf(holder) as Partial<ast.VariableDeclaration>).type;
      const isMember = taken || local.parent.kind === ast.SyntaxKind.BindingElement;
      const isShadow = importsOf(local.getSourceFile()).has(local.text) && !isLoaded(local);
      const isOpaque = isShadow || (type ?? outer)?.getText() === "any";
      if (!name || !isMember || isOpaque || isImported(name)) return undefined;
      return names.get(`#${name.text}`);
    }
    const [first, second] = text.split(".");
    return names.get(parentOf(fileName, second ? [first, second] : [first]) ?? "");
  };
  const declares: Link["declares"] = (source, _, targets) =>
    namesIn(nodesIn(source)).some((name) => {
      const [specifier = ""] = importsOf(name.getSourceFile()).get(name.text) ?? [];
      const isOwn = aliased(files, paths, specifier) ?? bindingOf(name);
      return !isOwn && /^(?!@blazetrails\/)(@[\w-][\w.-]*\/)?[\w-]/u.test(specifier);
    }) && targets().some((target) => modelKey(target) !== undefined);
  const exportsIn = (path: string, seen = new Set<string>()): string[] => {
    const { exports, stars } = modules.get(path) ?? { exports: new Map(), stars: [] };
    if (seen.has(path)) return [];
    seen.add(path);
    const starred = stars.map((specifier) => parentOf(path, [STAR], specifier) ?? "");
    return [...exports.keys(), ...starred.flatMap((key) => exportsIn(key.slice(0, -2), seen))];
  };
  const exported = (from: ast.Node): string[] => {
    const specifier = ast.isStringLiteral(from) ? from.text : undefined;
    const target = parentOf(from.getSourceFile().fileName, [lastName(from)!], specifier);
    return target?.endsWith(`#${STAR}`) ? exportsIn(target.slice(0, -2)) : [];
  };
  const sourceOf = (specifier: ast.Node): ast.SourceFile | undefined => {
    const { text } = specifier as ast.StringLiteral;
    const target = parentOf(specifier.getSourceFile().fileName, [STAR], text);
    return sources.find(({ fileName }) => `${fileName}#${STAR}` === target)?.sourceFile;
  };
  const link = Object.assign(findLinked, { sources, declares, exported, sourceOf });
  const usesSkipList = sources.some(({ text }) => text.includes(SKIP_LIST));
  const writers = usesSkipList ? sources.filter(({ text }) => WRITES_SKIP_LIST.test(text)) : [];
  const skipListWrites = ast.withTypeScript(typescript, () => {
    for (const { fileName: p, sourceFile } of writers) {
      const isRead = writtenIn(sourceFile);
      for (const { receiver, mutated, value } of readSkipListWrites(sourceFile, link)) {
        const key = modelKey(receiver);
        if (key === undefined || (key.startsWith(`${p}#`) && isRead(receiver))) continue;
        listWrites.push({ key, mutated, value });
      }
    }
    return skipListFlags(listWrites, superKeys, link);
  });
  return {
    superKeys,
    modelRegistry,
    defaultModels,
    renamedModels,
    modelFiles,
    mailerKeys,
    skipListWrites,
    link,
  };
}
