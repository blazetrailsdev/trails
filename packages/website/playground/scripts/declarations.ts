import { readdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";
import { PACKAGE_NAMES } from "@blazetrails/browser-runtime/package-names.ts";
import { DECLARED_ONLY } from "./declared-only.ts";

const PACKAGES_DIR = fileURLToPath(new URL("../../../../packages/", import.meta.url));
const TS_LIB_DIR = fileURLToPath(new URL("../../node_modules/typescript-5/lib/", import.meta.url));

/** `Temporal`'s types, which the framework's own declarations name and TypeScript 5 does not have. */
const TEMPORAL_LIB = fileURLToPath(
  new URL("../../../../node_modules/typescript-6/lib/lib.esnext.temporal.d.ts", import.meta.url),
);

/** The adapter type `db/schema.ts` names, as SQLite's `SchemaDumper` writes it after a migration. */
const SCHEMA_ADAPTER = "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";

type Manifest = { name: string; dependencies?: Record<string, string> };

const printer = ts.createPrinter({ removeComments: true });

/**
 * A declaration file without its comments, which the checker does not read:
 * about two thirds of TypeScript's lib files. The printer keeps
 * the `/// <reference>` directives.
 */
function slim(path: string, text: string): string {
  return printer.printFile(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false));
}

type Exports = string | null | { [key: string]: Exports } | Exports[];
type Package = { name: string; root: string; manifest: Manifest & { exports?: Exports } };

function typesTarget(entry: Exports): string | null {
  if (typeof entry === "string") return entry.endsWith(".d.ts") ? entry : null;
  if (entry === null) return null;
  if (Array.isArray(entry)) return entry.map(typesTarget).find((t) => t) ?? null;
  for (const key of ["types", "import", "default"]) {
    if (key in entry) {
      const t = typesTarget(entry[key]);
      if (t) return t;
    }
  }
  return null;
}

function exportTypes(pkg: Package, subpath: string): string | null {
  const exports = pkg.manifest.exports;
  if (exports === undefined || typeof exports === "string" || Array.isArray(exports)) {
    return subpath === "." ? ((pkg.manifest as { types?: string }).types ?? null) : null;
  }
  if (exports && subpath in exports) return typesTarget(exports[subpath]);
  for (const [key, value] of Object.entries(exports ?? {})) {
    const star = key.indexOf("*");
    if (star < 0) continue;
    const [head, tail] = [key.slice(0, star), key.slice(star + 1)];
    if (subpath.startsWith(head) && subpath.endsWith(tail) && subpath.length >= key.length - 1) {
      const target = typesTarget(value);
      if (target)
        return target.replace("*", subpath.slice(head.length, subpath.length - tail.length));
    }
  }
  return null;
}

/**
 * The module specifiers a declaration file names. `ts.preProcessFile` misses
 * `export * as X from`, so the specifiers are read off the syntax tree.
 */
export function moduleSpecifiers(path: string, text: string): string[] {
  const specs: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      specs.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      specs.push(node.argument.literal.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteral(node.moduleReference.expression)
    ) {
      specs.push(node.moduleReference.expression.text);
    } else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      specs.push(node.name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false));
  return specs;
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    (s) => s.isFile(),
    () => false,
  );
}

async function relativeDeclaration(from: string, spec: string): Promise<string | null> {
  const base = new URL(spec, `file://${from}`).pathname;
  const stem = base
    .replace(/\.(m|c)?js$/, "")
    .replace(/\.(m|c)?ts$/, "")
    .replace(/\.d$/, "");
  for (const candidate of [`${stem}.d.ts`, `${stem}.d.mts`, `${stem}/index.d.ts`]) {
    if (await exists(candidate)) return candidate;
  }
  return null;
}

/**
 * The declarations the playground's type checker reads for each starter: the
 * ones every starter has, and what each one's own packages add. Built once, at
 * build time.
 */
export async function starterDeclarations(): Promise<{
  shared: Record<string, string>;
  own: Record<string, Record<string, string>>;
}> {
  const slimmed = new Map<string, string>();
  const all: [string, Record<string, string>][] = [];
  for (const [id, names] of Object.entries(PACKAGE_NAMES))
    all.push([id, await declarationFiles([...names, ...(DECLARED_ONLY[id] ?? [])], slimmed)]);
  const isShared = (path: string) => all.every(([, files]) => path in files);
  const pick = (files: Record<string, string>, keep: (path: string) => boolean) =>
    Object.fromEntries(Object.entries(files).filter(([path]) => keep(path)));
  return {
    shared: pick(all[0][1], isShared),
    own: Object.fromEntries(all.map(([id, files]) => [id, pick(files, (path) => !isShared(path))])),
  };
}

/**
 * One starter's declarations, keyed by the path the checker
 * sees them at: the `.d.ts` files reachable from the `names` entry
 * points through their imports, re-exports and references, under
 * `/node_modules/`, and TypeScript's lib files under `/lib/`. `slimmed`
 * keeps each file's text for the next starter.
 */
async function declarationFiles(
  names: readonly string[],
  slimmed: Map<string, string>,
): Promise<Record<string, string>> {
  const slimOnce = (path: string, text: string) => {
    if (!slimmed.has(path)) slimmed.set(path, slim(path, text));
    return slimmed.get(path)!;
  };
  const dirs = new Map<string, string>();
  const manifests = new Map<string, Manifest>();
  for (const dir of await readdir(PACKAGES_DIR)) {
    const text = await readFile(`${PACKAGES_DIR}${dir}/package.json`, "utf8").catch(() => null);
    if (text === null) continue;
    const manifest = JSON.parse(text) as Manifest;
    dirs.set(manifest.name, dir);
    manifests.set(manifest.name, manifest);
  }
  const wanted = names.map((n) => n.split("/").slice(0, 2).join("/"));
  const seen = new Set<string>();
  while (wanted.length) {
    const name = wanted.pop()!;
    if (seen.has(name) || !dirs.has(name)) continue;
    seen.add(name);
    wanted.push(...Object.keys(manifests.get(name)!.dependencies ?? {}));
  }
  const packages = new Map<string, Package>();
  for (const name of seen) {
    packages.set(name, {
      name,
      root: `${PACKAGES_DIR}${dirs.get(name)}/`,
      manifest: manifests.get(name)!,
    });
  }
  const resolveBare = (spec: string): string | null => {
    const parts = spec.split("/");
    const name = spec.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
    const pkg = packages.get(name);
    if (!pkg) return null;
    const rest = spec.slice(name.length);
    const target = exportTypes(pkg, rest ? `.${rest}` : ".");
    return target ? new URL(target, `file://${pkg.root}`).pathname : null;
  };
  const files: Record<string, string> = {};
  const queue = [...names, SCHEMA_ADAPTER].map(resolveBare).filter((p): p is string => p !== null);
  const visited = new Set<string>();
  while (queue.length) {
    const path = queue.pop()!;
    if (visited.has(path)) continue;
    visited.add(path);
    const pkg = [...packages.values()].find((p) => path.startsWith(p.root));
    if (!pkg) continue;
    const text = await readFile(path, "utf8").catch(() => null);
    if (text === null) continue;
    files[`/node_modules/${pkg.name}/${path.slice(pkg.root.length)}`] = slimOnce(path, text);
    files[`/node_modules/${pkg.name}/package.json`] ??= await readFile(
      `${pkg.root}package.json`,
      "utf8",
    );
    for (const ref of ts.preProcessFile(text, false, false).referencedFiles) {
      const next = await relativeDeclaration(path, ref.fileName);
      if (next) queue.push(next);
    }
    for (const spec of moduleSpecifiers(path, text)) {
      const next = spec.startsWith(".") ? await relativeDeclaration(path, spec) : resolveBare(spec);
      if (next) queue.push(next);
    }
  }
  for (const path of await readdir(TS_LIB_DIR)) {
    if (/^lib\..*\.d\.ts$/.test(path))
      files[`/lib/${path}`] = slimOnce(path, await readFile(`${TS_LIB_DIR}${path}`, "utf8"));
  }
  files["/lib/lib.esnext.temporal.d.ts"] = slimOnce(
    TEMPORAL_LIB,
    await readFile(TEMPORAL_LIB, "utf8"),
  );
  return files;
}
