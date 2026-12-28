#!/usr/bin/env -S pnpm exec tsx
/**
 * The exports ratchet (RFC 0260 § 4): a top-level TS class, module, function
 * or constant in a Rails-matched file that no `exports` entry of its
 * package.json reaches. `javascriptIncludeTag` and `preloadLinkTag`, ported
 * in actionview's `helpers/asset-tag-helper.ts` and importable by no app until
 * trails#10792, are the shape: every other gate scores the declaration, none
 * what a consumer can import.
 *
 * An entry is each `exports` target (a `*` target names every file it
 * matches), mapped from `dist/` back to its source. A name is reached when an
 * entry exports it, directly, through `export *` / `export { … } from` /
 * `export * as`, or through an imported binding it re-exports. A helper is
 * reached through its host: a function whose file exports a reached name and
 * names the function again (`static aliasAttribute = aliasAttribute`, an
 * object-literal module member) counts as reached.
 *
 * Each package's count is held to unexported-mark.json, only-shrink:
 * `--tighten` writes it DOWN, and a package with no mark is held to zero.
 *
 *   pnpm parity:api:exports                    # gate
 *   pnpm parity:api:exports --tighten          # narrow marks
 *   pnpm parity:api:exports --package <pkg>    # one package
 *
 * Run `pnpm parity:api` first so output/ts-api.json and api-comparison.json
 * are fresh.
 */
import type { Manifests } from "./manifests.js";
import { isCount, readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { parityConfig } from "../root.js";
import * as path from "path";
import { readFile, readdir, stat } from "fs/promises";
import { fileURLToPath } from "url";
import { OUTPUT_DIR, PACKAGE_DIR_OVERRIDES, packageDirPath, packageSrcDir } from "./config.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { scopeOf, scopedMarks } from "./scope.js";

export const description =
  "gate the exports ratchet: top-level TS names a Rails constant backs are exported";

/** The gate key of each package's `unexported-mark.json`. */
const MARK_GATE = "unexported";

/** One source file's export statements, as read from its text. */
export interface ModuleExports {
  /** Names the file declares and exports itself. */
  local: Set<string>;
  /** `export { a as b } from "x"`: exported name → [specifier, imported name]. */
  named: Map<string, [string, string]>;
  /** `export * from "x"` specifiers. */
  star: string[];
  /** `export * as N from "x"` specifiers, every name of which N carries. */
  starAs: string[];
  /** `import { a as b } from "x"`: local binding → [specifier, imported name]. */
  imports: Map<string, [string, string]>;
}

const DECL =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:class|function\*?|const|let|var|enum|namespace)\s+([\w$]+)/gm;

export function parseExports(source: string): ModuleExports {
  const out: ModuleExports = {
    local: new Set(),
    named: new Map(),
    star: [],
    starAs: [],
    imports: new Map(),
  };
  for (const m of source.matchAll(DECL)) out.local.add(m[1]);
  for (const m of source.matchAll(/^export\s+\*\s+from\s+["']([^"']+)["']/gm)) out.star.push(m[1]);
  for (const m of source.matchAll(/^export\s+\*\s+as\s+[\w$]+\s+from\s+["']([^"']+)["']/gm)) {
    out.starAs.push(m[1]);
  }
  for (const m of source.matchAll(/^import\s+\{([^}]*)\}\s+from\s+["']([^"']+)["']/gm)) {
    for (const [imported, local] of specifiers(m[1])) out.imports.set(local, [m[2], imported]);
  }
  for (const m of source.matchAll(/^export\s+\{([^}]*)\}(?:\s+from\s+["']([^"']+)["'])?/gm)) {
    for (const [inner, exported] of specifiers(m[1])) {
      if (m[2] !== undefined) out.named.set(exported, [m[2], inner]);
      else if (out.imports.has(inner)) out.named.set(exported, out.imports.get(inner)!);
      else out.local.add(inner);
    }
  }
  return out;
}

function specifiers(list: string): [string, string][] {
  return list
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/^type\s/.test(s))
    .map((s) => {
      const [inner, outer] = s.split(/\s+as\s+/);
      return [inner.trim(), (outer ?? inner).trim()];
    });
}

/** `./x.js` from `dir/file.ts` → `dir/x.ts`, or null for a bare specifier. */
function resolveSpecifier(from: string, spec: string, files: ReadonlySet<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  const stem = base.replace(/\.(m?js|ts)$/, "");
  for (const candidate of [`${stem}.ts`, `${stem}/index.ts`]) {
    if (files.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Every `file::name` an entry reaches. `sources` holds each lib-relative
 * file's text; `entries` the lib-relative files package.json names.
 */
export function reachedNames(
  sources: ReadonlyMap<string, string>,
  entries: readonly string[],
): Set<string> {
  const files = new Set(sources.keys());
  const parsed = new Map<string, ModuleExports>();
  const exportsOf = (file: string) =>
    parsed.get(file) ?? parsed.set(file, parseExports(sources.get(file)!)).get(file)!;
  const reached = new Set<string>();
  const visitedAll = new Set<string>();
  const visit = (file: string, name: string): void => {
    const key = `${file}::${name}`;
    if (reached.has(key)) return;
    reached.add(key);
    const mod = exportsOf(file);
    const via = mod.named.get(name) ?? mod.imports.get(name);
    if (via) {
      const target = resolveSpecifier(file, via[0], files);
      if (target) visit(target, via[1]);
      return;
    }
    if (mod.local.has(name)) return;
    for (const spec of mod.star) {
      const target = resolveSpecifier(file, spec, files);
      if (target) visit(target, name);
    }
  };
  const visitAll = (file: string): void => {
    if (visitedAll.has(file)) return;
    visitedAll.add(file);
    const mod = exportsOf(file);
    for (const name of [...mod.local, ...mod.named.keys()]) visit(file, name);
    for (const spec of [...mod.star, ...mod.starAs]) {
      const target = resolveSpecifier(file, spec, files);
      if (target) visitAll(target);
    }
  };
  for (const entry of entries) if (files.has(entry)) visitAll(entry);
  return reached;
}

/** Every file an entry loads, through any import or re-export. */
export function loadedFiles(
  sources: ReadonlyMap<string, string>,
  entries: readonly string[],
): Set<string> {
  const files = new Set(sources.keys());
  const loaded = new Set<string>();
  const queue = entries.filter((e) => files.has(e));
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (loaded.has(file)) continue;
    loaded.add(file);
    for (const m of sources.get(file)!.matchAll(/^(?:import|export)\b[^;]*?["']([^"']+)["']/gms)) {
      const target = resolveSpecifier(file, m[1], files);
      if (target && !loaded.has(target)) queue.push(target);
    }
  }
  return loaded;
}

/** A class seated on a namespace object (`Nodes.Not = Not`, `constSet(Nodes, "Not", Not)`) is reached through the namespace. */
export function isSeated(name: string, source: string): boolean {
  const n = name.replace(/\$/g, "\\$");
  return (
    new RegExp(`\\.${n}\\s*=\\s*${n}\\b`).test(source) ||
    new RegExp(`constSet\\([^,]+,\\s*["']${n}["'],\\s*${n}\\s*\\)`).test(source)
  );
}

/**
 * A function or `ClassMethods` named again in a file whose host (a class or module the file
 * exports) is reached, by an entry or through a namespace seat, is reached
 * through that host.
 */
export function reachedThroughHost(name: string, source: string, hostReached: boolean): boolean {
  if (!hostReached) return false;
  const uses = source.match(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}(?![\\w$])`, "g"));
  return (uses?.length ?? 0) > 1;
}

/** The lib-relative files a package.json `exports` target names. */
export function entryFiles(
  exportsField: unknown,
  files: readonly string[],
  distToLib: (target: string) => string | null,
): string[] {
  const targets: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === "string") targets.push(value);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(exportsField);
  const out = new Set<string>();
  for (const target of targets) {
    if (!/\.m?js$/.test(target)) continue;
    const lib = distToLib(target);
    if (lib === null) continue;
    if (!lib.includes("*")) {
      out.add(lib);
      continue;
    }
    const [head, tail] = lib.split("*");
    for (const file of files) {
      if (file.startsWith(head) && file.endsWith(tail)) out.add(file);
    }
  }
  return [...out];
}

async function listTs(dir: string, rel = ""): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(path.join(dir, rel), { withFileTypes: true })) {
    const child = path.posix.join(rel, entry.name);
    if (entry.isDirectory()) out.push(...(await listTs(dir, child)));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts")) out.push(child);
  }
  return out;
}

interface TsPackage {
  classes?: Record<string, { name: string; file?: string }>;
  modules?: Record<string, { name: string; file?: string }>;
  fileFunctions?: Record<string, { name: string; internal?: boolean; visibility?: string }[]>;
  fileConstants?: Record<string, Record<string, unknown>>;
}

interface ComparisonResult {
  package: string;
  files: { expectedTsFile: string; tsFileExists: boolean }[];
}

/** Each package's unreached `file::name`s, for the matched files only. */
export async function unexported(
  only: string | null,
  manifests?: Manifests,
): Promise<Record<string, string[]>> {
  const tsApi = (manifests?.ts ??
    JSON.parse(await readFile(path.join(OUTPUT_DIR, "ts-api.json"), "utf8"))) as {
    packages: Record<string, TsPackage>;
  };
  const comparison = JSON.parse(
    await readFile(path.join(OUTPUT_DIR, "api-comparison.json"), "utf8"),
  ) as { results: ComparisonResult[] };
  const out: Record<string, string[]> = {};
  for (const result of comparison.results) {
    const pkg = result.package;
    if (only !== null && pkg !== only) continue;
    const ts = tsApi.packages[pkg];
    if (!ts) continue;
    const srcDir = packageSrcDir(pkg);
    const pkgDir = packageDirPath(PACKAGE_DIR_OVERRIDES[pkg] ?? pkg);
    const libRoot = path.join(pkgDir, "lib");
    if (!(await stat(libRoot).catch(() => null))) continue;
    const prefix = path.relative(libRoot, srcDir).split(path.sep).join("/");
    const files = await listTs(libRoot);
    const sources = new Map<string, string>();
    for (const file of files) sources.set(file, await readFile(path.join(libRoot, file), "utf8"));
    const manifest = JSON.parse(await readFile(path.join(pkgDir, "package.json"), "utf8")) as {
      exports?: unknown;
      main?: string;
    };
    const entries = entryFiles(
      manifest.exports ?? manifest.main ?? "./dist/index.js",
      files,
      (target) => {
        const rel = target.replace(/^\.\//, "");
        return rel.startsWith("dist/") ? rel.slice(5).replace(/\.m?js$/, ".ts") : null;
      },
    );
    const reached = reachedNames(sources, entries);
    const loaded = loadedFiles(sources, entries);
    const libFile = (file: string) => (prefix ? `${prefix}/${file}` : file);
    const matched = new Set(
      result.files.filter((f) => f.tsFileExists).map((f) => f.expectedTsFile),
    );
    const hostReached = (lib: string, source: string) =>
      [...parseExports(source).local].some(
        (host) => reached.has(`${lib}::${host}`) || (loaded.has(lib) && isSeated(host, source)),
      );
    const missing = new Set<string>();
    const check = (file: string, name: string, helper: boolean) => {
      if (!matched.has(file) || name.includes(".") || name.startsWith("_")) return;
      const lib = libFile(file);
      const source = sources.get(lib);
      if (source === undefined || !parseExports(source).local.has(name)) return;
      if (reached.has(`${lib}::${name}`)) return;
      if (loaded.has(lib) && isSeated(name, source)) return;
      if (helper && reachedThroughHost(name, source, hostReached(lib, source))) return;
      missing.add(`${file}::${name}`);
    };
    for (const owners of [ts.classes ?? {}, ts.modules ?? {}]) {
      for (const info of Object.values(owners))
        if (info.file) check(info.file, info.name, info.name === "ClassMethods");
    }
    for (const [file, fns] of Object.entries(ts.fileFunctions ?? {})) {
      for (const fn of fns) {
        if (fn.internal || fn.visibility === "private") continue;
        check(file, fn.name, true);
      }
    }
    for (const [file, names] of Object.entries(ts.fileConstants ?? {})) {
      for (const name of Object.keys(names)) check(file, name, false);
    }
    if (missing.size > 0) out[pkg] = [...missing].sort();
  }
  return out;
}

export async function main(argv: string[], manifests?: Manifests): Promise<number> {
  const scope = scopeOf(argv);
  const tighten = argv.includes("--tighten");
  const unreadable = await unreadableArtifactMessage(
    "exports gate",
    path.join(OUTPUT_DIR, "api-comparison.json"),
    process.env,
  );
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const rows = await unexported(scope, manifests);
  const current = Object.fromEntries(Object.entries(rows).map(([pkg, r]) => [pkg, r.length]));
  const marks = scopedMarks(await readPackageMarks(MARK_GATE, isCount, parityConfig), scope);
  const grew = exceedances(marks, current);
  const stale = staleMarks(marks, current);
  if (tighten) {
    if (grew.length > 0) {
      console.error("exports gate: refusing to tighten while the mark is EXCEEDED.");
      return 1;
    }
    await writePackageMarks(MARK_GATE, tightened(marks, current), parityConfig, Object.keys(marks));
    console.log(
      `Wrote each package's ${MARK_GATE}-mark.json: narrowed ${stale.length} package(s).`,
    );
    return 0;
  }
  if (grew.length > 0) {
    console.error(`exports gate: ${grew.length} package(s) GREW past the committed mark.`);
    console.error("Export the name from the package entry, rather than raising the mark.");
    for (const g of grew) {
      console.error(`  + ${g.package}: mark ${g.mark} → current ${g.current}`);
      for (const row of rows[g.package] ?? []) console.error(`      ${row}`);
    }
    return 1;
  }
  if (stale.length > 0) {
    console.error(`exports gate: ${stale.length} mark(s) above the measurement — narrow with`);
    console.error("`pnpm parity:api:exports --tighten`.");
    for (const s of stale) console.error(`  - ${s.package}: mark ${s.mark} → current ${s.current}`);
    return 1;
  }
  const total = Object.values(current).reduce((a, b) => a + b, 0);
  console.log(`exports gate: ${total} unexported name(s), at the mark.`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
