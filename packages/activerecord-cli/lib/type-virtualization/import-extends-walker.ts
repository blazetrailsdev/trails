import type ts from "typescript-5";
import * as ast from "./ts-ast.js";
import { readSkipListWrites, SKIP_LIST } from "./walker.js";

type Ref = readonly [specifier: string, name: string];
type Parent = readonly [local: string, member?: string];
interface Module {
  classes: readonly (readonly [name: string, parent: Parent, top: boolean])[];
  imports: ReadonlyMap<string, Ref>;
  exports: ReadonlyMap<string, Ref | string>;
  stars: readonly string[];
  skipListWrites: readonly (readonly [receiver: Parent, mutated: boolean])[];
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
    } else if (
      typescript.isExportAssignment(statement) &&
      statement.isExportEquals !== true &&
      typescript.isIdentifier(statement.expression)
    ) {
      exports.set("default", statement.expression.text);
    } else if (
      typescript.isClassDeclaration(statement) &&
      statement.name !== undefined &&
      has(statement, typescript.SyntaxKind.ExportKeyword)
    ) {
      const name = statement.name.text;
      exports.set(has(statement, typescript.SyntaxKind.DefaultKeyword) ? "default" : name, name);
    }
    visit(statement, true);
  }
  const skipListWrites = ast.withTypeScript(typescript, () => {
    if (!text.includes(SKIP_LIST)) return [];
    using retained = ast.tsParser().createSourceFile(fileName, text);
    return readSkipListWrites(retained.sourceFile).flatMap(({ receiver, mutated }) => {
      const name = /^([\w$]+)(?:\.([\w$]+))?$/u.exec(receiver.getText());
      const parent: Parent | undefined = name?.[2]
        ? [name[1], name[2]]
        : name
          ? [name[1]]
          : undefined;
      return parent && parent[0] !== "super" ? [[parent, mutated] as const] : [];
    });
  });
  return { classes, imports, exports, stars, skipListWrites };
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

function parentsOf(
  files: ReadonlyMap<string, string>,
  modules: ReadonlyMap<string, Module>,
): (path: string, parent: Parent) => string | undefined {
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
    const target = specifier.startsWith(".") ? locate(files, path, specifier) : undefined;
    if (target === undefined) return unresolved === undefined ? undefined : `#${unresolved}`;
    return name === STAR ? `${target}#${STAR}` : exported(target, name, seen);
  };
  const bound = (path: string, local: string, seen: Set<string>): string | undefined => {
    const ref = modules.get(path)?.imports.get(local);
    if (ref === undefined) return `${path}#${local}`;
    return referenced(path, ref, ref[1] === "default" || ref[1] === STAR ? local : ref[1], seen);
  };
  return (path, [local, member]) => {
    const target = bound(path, local, new Set());
    if (member === undefined || target === undefined) return target;
    if (FRAMEWORK_NAMESPACE.test(target))
      return member === "Base" ? target.replace(/#.*$/u, "#Base") : undefined;
    if (target.endsWith(`#${STAR}`)) return exported(target.slice(0, -2), member, new Set());
    return `#${member}`;
  };
}

export type ModuleCache = Map<string, { text: string; module: Module }>;

export interface ImportWalkerResult {
  superKeys: Map<string, string>;
  modelRegistry: Set<string>;
  defaultModels: Set<string>;
  modelFiles: Set<string>;
  mailerKeys: Set<string>;
  skipListWrites: Map<string, boolean>;
}

/** @noRailsEquivalent PERMANENT */
export function collectImportedBaseDescendants(
  typescript: typeof ts,
  files: ReadonlyMap<string, string>,
  cache: ModuleCache = new Map(),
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
  const parentOf = parentsOf(files, modules);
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
        if (isDefault || exports.get(name) === name) modelRegistry.add(key);
      }
      grew = true;
    }
  }
  for (const [key, parent] of byName) {
    if (ambiguous.has(parent)) superKeys.set(key, ACTIVE_RECORD_BASE);
  }
  const skipListWrites = new Map<string, boolean>();
  for (const [p, { skipListWrites: writes }] of modules) {
    for (const [receiver, mutated] of writes) {
      const key = names.get(parentOf(p, receiver) ?? "");
      if (key === undefined || key.startsWith(`${p}#`)) continue;
      skipListWrites.set(key, mutated || skipListWrites.get(key) === true);
    }
  }
  return { superKeys, modelRegistry, defaultModels, modelFiles, mailerKeys, skipListWrites };
}
