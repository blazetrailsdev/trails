/**
 * `rails:find`, and `parity explain` given a name: map a trails test name or a
 * method or constant to its vendored Ruby `file:line`, so fidelity work needn't
 * hand-grep `vendor/`. Reads the manifests the comparers emit (`rails-tests.json`,
 * `rails-api.json`), built on the first run, and falls back to a scoped grep of
 * the vendored source when neither hits.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { spawnSync, type SpawnSyncOptions } from "child_process";
import { existsSync, readFileSync } from "fs";

import { configOutputDir } from "./config.js";
import { commandsOf, extractionCaches } from "./comparison.js";
import { ROOT_DIR, parityConfig } from "./root.js";
import type { ApiManifest } from "./types.js";
import {
  SOURCES,
  libEntryFilesManifest,
  libExtraPathsManifest,
  libPathsManifest,
  resolveSourcePath,
  testPathsManifest,
  VENDOR_DIR,
} from "./vendored.js";
import type { TestCaseInfo, TestManifest } from "@blazetrails/app-parity/test-compare/types";

export const description =
  "find a test, method or constant in the vendored Ruby (--all, --refresh)";

/** Where each result came from — printed so the caller knows how it matched. */
export type FindMode = "test" | "method" | "constant" | "grep";

export interface FindResult {
  mode: FindMode;
  /** Path relative to the worktree root (POSIX), e.g. `vendor/rails/v8.1.4.1/...`. */
  file: string;
  line: number;
  /** Test path, qualified method name, or the matched source line. */
  label: string;
  /** The name/description equalled the query (vs merely contained it). */
  exact: boolean;
}

// Per-package base dir (relative to the worktree root) for vendored test cases.
// Mirrors `vendor/sources.ts` (`vendor:fetch --print-test-paths`); relative so
// joining with the CURRENT root resolves in any worktree.
function repoRelative(abs: string): string {
  return toPosix(path.relative(path.dirname(VENDOR_DIR), abs));
}

function repoRelativeManifest(manifest: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(manifest).map(([pkg, abs]) => [pkg, repoRelative(abs)]));
}

export const TEST_BASE: Record<string, string> = repoRelativeManifest(testPathsManifest());

const LIB_PATHS = libPathsManifest();
const LIB_ENTRY_FILES = libEntryFilesManifest();
const LIB_EXTRA_PATHS = libExtraPathsManifest();

/** What the Ruby manifest records of a method, or with no `line` of a constant. */
export interface RubyEntry {
  name: string;
  file: string;
  line?: number;
  /** The file relative to `vendor/`, where the extractor recorded it. */
  vendorFile?: string;
}

function declares(file: string, { name, line }: RubyEntry): boolean {
  const lines = readFileSync(file, "utf-8").split("\n");
  if (line === undefined) return lines.some((l) => l.trimStart().startsWith(`${name} =`));
  return lines[line - 1]?.includes(name) ?? false;
}

/**
 * Where the file of `entry` is: under the lib directory of `pkg`, another the
 * package adds, or its entry file. Two of them can share a name, as globalid's
 * `global_id.rb` and `global_id/global_id.rb` do, and the one that declares
 * `entry` is then the one meant.
 */
export function rubyPath(pkg: string, entry: RubyEntry, exists = existsSync): string {
  if (entry.vendorFile !== undefined) return `vendor/${entry.vendorFile}`;
  const { file } = entry;
  const own = path.join(LIB_PATHS[pkg], file);
  const others = [LIB_ENTRY_FILES[pkg] ?? "", ...(LIB_EXTRA_PATHS[pkg] ?? [])];
  const found = [own, ...others.map((p) => (p.endsWith(`/${file}`) ? p : path.join(p, file)))]
    .map((p) => path.normalize(p))
    .filter((p) => exists(p));
  const meant = found.length > 1 ? found.find((p) => declares(p, entry)) : undefined;
  return repoRelative(meant ?? found[0] ?? own);
}

const manifest = (tool: "api-compare" | "test-compare", name: string): string =>
  toPosix(path.relative(ROOT_DIR, path.join(configOutputDir(parityConfig, ROOT_DIR, tool), name)));
export const TEST_MANIFEST = manifest("test-compare", "rails-tests.json");
export const API_MANIFEST = manifest("api-compare", "rails-api.json");

// Bumped by `pnpm vendor:fetch` whenever the pinned Rails/gem versions change;
// a manifest older than it was built against a prior vendor tree and may be
// stale. (New trails tests/methods can also stale it, but the vendored version
// is the coarse, always-present signal — cf. api-compare's ts-cache drift.)
export const LOCKFILE = "vendor/sources.lock.json";

/** Grep fallback is scoped here: in trails, to the AR most fidelity work reads. */
export const GREP_SCOPE = SOURCES.some((source) => source.name === "rails")
  ? repoRelative(resolveSourcePath("rails", "activerecord"))
  : "vendor";
const MAX_GREP_RESULTS = 40;

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

export async function mtimeMs(root: string, rel: string): Promise<number | null> {
  try {
    return (await fs.stat(path.join(root, rel))).mtimeMs;
  } catch {
    return null;
  }
}

async function readJson<T>(root: string, rel: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(path.join(root, rel), "utf-8")) as T;
  } catch {
    return null;
  }
}

// ── Test-name lookup (reuses test-compare's rails-tests.json) ──

// A test matches when the query (case-insensitive) equals ("exact") or is a
// substring ("partial") of its description, qualified path, or the Rails method
// name Minitest derives from the description — so a trails description ("has
// primary key") and the Rails method name (`test_has_primary_key`) both hit.
// Rails builds that name as `test_#{name.gsub(/\s+/, '_')}` — collapsing
// whitespace runs ONLY, preserving case and punctuation (activesupport/lib/
// active_support/testing/declarative.rb). Replicate it exactly (lowercased,
// since `needle` is), not a broader sanitize, or punctuation-bearing
// descriptions ("doesn't …", "a != b") would diverge from the real method name.
function testMatch(tc: TestCaseInfo, needle: string): "exact" | "partial" | false {
  const desc = tc.description.toLowerCase();
  const railsName = ("test_" + tc.description.replace(/\s+/g, "_")).toLowerCase();
  if (desc === needle || railsName === needle) return "exact";
  if (desc.includes(needle) || railsName.includes(needle) || tc.path.toLowerCase().includes(needle))
    return "partial";
  return false;
}

export function findTests(manifest: TestManifest, query: string): FindResult[] {
  const needle = query.toLowerCase();
  const results: FindResult[] = [];
  for (const [pkg, info] of Object.entries(manifest.packages)) {
    const base = TEST_BASE[pkg];
    if (!base) continue;
    for (const tf of info.files) {
      for (const tc of tf.testCases) {
        const m = testMatch(tc, needle);
        if (m) {
          results.push({
            mode: "test",
            file: toPosix(path.join(base, tf.file)),
            line: tc.line,
            label: tc.path,
            exact: m === "exact",
          });
        }
      }
    }
  }
  return sortResults(results);
}

// Exact matches first, then alphabetically by label — stable across runs.
function sortResults(results: FindResult[]): FindResult[] {
  return results.sort(
    (a, b) => Number(b.exact) - Number(a.exact) || a.label.localeCompare(b.label),
  );
}

// ── Method / constant lookup (reuses api-compare's rails-api.json) ──

type Method = Partial<RubyEntry> & { name: string };

export function findMethods(manifest: ApiManifest, query: string): FindResult[] {
  const needle = query.toLowerCase();
  const results: FindResult[] = [];
  for (const [pkg, info] of Object.entries(manifest.packages)) {
    if (!Object.hasOwn(LIB_PATHS, pkg)) continue;
    const pushMethod = (owner: string, m: Method, isStatic: boolean) => {
      if (!m.file) return;
      const name = m.name.toLowerCase();
      if (name !== needle && !name.includes(needle)) return;
      results.push({
        mode: "method",
        file: rubyPath(pkg, { ...m, file: m.file }),
        line: m.line ?? 0,
        label: `${owner}${isStatic ? "." : "#"}${m.name}`,
        exact: name === needle,
      });
    };
    for (const group of [info.classes, info.modules]) {
      for (const [owner, ci] of Object.entries(group)) {
        for (const m of ci.instanceMethods) pushMethod(owner, m, false);
        for (const m of ci.classMethods) pushMethod(owner, m, true);
      }
    }
    for (const [file, consts] of Object.entries(info.fileConstants ?? {})) {
      for (const cname of Object.keys(consts)) {
        const name = cname.toLowerCase();
        if (name !== needle && !name.includes(needle)) continue;
        results.push({
          mode: "constant",
          file: rubyPath(pkg, { name: cname, file }),
          line: 0,
          label: cname,
          exact: name === needle,
        });
      }
    }
  }
  return sortResults(results);
}

// ── Grep fallback (pure fs walk of vendor/rails/v8.1.4.1/activerecord) ──

async function walk(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await walk(full)));
    } else if (e.name.endsWith(".rb")) {
      out.push(full);
    }
  }
  return out;
}

export async function grepVendor(root: string, query: string): Promise<FindResult[]> {
  const scope = path.join(root, GREP_SCOPE);
  const files = await walk(scope);
  const needle = query.toLowerCase();
  const results: FindResult[] = [];
  for (const file of files) {
    let text;
    try {
      text = await fs.readFile(file, "utf-8");
    } catch {
      continue;
    }
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        results.push({
          mode: "grep",
          file: toPosix(path.relative(root, file)),
          line: i + 1,
          label: lines[i].trim(),
          exact: false,
        });
        if (results.length >= MAX_GREP_RESULTS) return results;
      }
    }
  }
  return results;
}

// ── Orchestration ──

/** Per-mode cap on displayed matches; excess is counted in `suppressed`. */
export const MAX_PER_MODE = 25;

export interface FindOutput {
  results: FindResult[];
  /** Which mode(s) actually produced results, in priority order. */
  modes: FindMode[];
  /** True when substring hits were dropped because exact hits existed. */
  exactOnly: boolean;
  /** How many matches were dropped by the exact filter + per-mode cap. */
  suppressed: number;
  /**
   * Manifest paths that predate `vendor/sources.lock.json` — i.e. built against
   * an older vendor tree, so their `file:line` may be stale. Empty when fresh
   * or when the manifest fell back to grep. Rebuild via `--refresh`.
   */
  stale: string[];
}

export interface FindOptions {
  /** Keep substring hits even when exact ones exist, and lift the per-mode cap. */
  all?: boolean;
}

// Index hits (test + method/constant) win; grep runs only when neither hits. A
// missing manifest simply skips that mode. When exact hits exist we drop the
// substring noise (e.g. a `find_by` query buried under 100 test descriptions
// that merely contain "find_by") unless `all` is set. Each mode is then capped.
export async function railsFind(
  root: string,
  query: string,
  opts: FindOptions = {},
): Promise<FindOutput> {
  const [testManifest, apiManifest] = await Promise.all([
    readJson<TestManifest>(root, TEST_MANIFEST),
    readJson<ApiManifest>(root, API_MANIFEST),
  ]);

  let results: FindResult[] = [];
  if (testManifest) results.push(...findTests(testManifest, query));
  if (apiManifest) results.push(...findMethods(apiManifest, query));
  if (results.length === 0) results = await grepVendor(root, query);

  // Flag any USED manifest whose mtime predates the vendor lockfile — its
  // file:line may point into a since-changed Rails tree.
  const lockMs = await mtimeMs(root, LOCKFILE);
  const stale: string[] = [];
  for (const [manifest, present, used] of [
    [TEST_MANIFEST, testManifest, results.some((r) => r.mode === "test")],
    [API_MANIFEST, apiManifest, results.some((r) => r.mode === "method" || r.mode === "constant")],
  ] as const) {
    if (lockMs === null || !present || !used) continue;
    const m = await mtimeMs(root, manifest);
    if (m !== null && m < lockMs) stale.push(manifest);
  }

  const total = results.length;
  const exactOnly = !opts.all && results.some((r) => r.exact);
  if (exactOnly) results = results.filter((r) => r.exact);

  if (!opts.all) {
    const perMode = new Map<FindMode, number>();
    results = results.filter((r) => {
      const n = (perMode.get(r.mode) ?? 0) + 1;
      perMode.set(r.mode, n);
      return n <= MAX_PER_MODE;
    });
  }

  const modes = [...new Set(results.map((r) => r.mode))];
  return { results, modes, exactOnly, suppressed: total - results.length, stale };
}

const MODE_HEADINGS: Record<FindMode, string> = {
  test: "test-index (rails-tests.json)",
  method: "api-index (rails-api.json)",
  constant: "api-index (rails-api.json)",
  grep: `grep fallback (${GREP_SCOPE})`,
};

function render(results: FindResult[]): string {
  const out: string[] = [];
  for (const mode of new Set(results.map((r) => r.mode))) {
    const list = results.filter((r) => r.mode === mode);
    out.push(`\n# ${MODE_HEADINGS[mode]} — ${list.length} match(es)`);
    for (const r of list) {
      const loc = r.line > 0 ? `${r.file}:${r.line}` : r.file;
      out.push(`  ${loc}\t${r.label}`);
    }
  }
  return out.join("\n");
}

/** Builds each manifest that is missing, or with `refresh` both, by the comparison's own extractors. */
async function ensureManifests(root: string, refresh: boolean): Promise<void> {
  delete process.env.PARITY_OUTPUT_DIR;
  if (refresh) process.env.API_COMPARE_FORCE = process.env.TEST_COMPARE_FORCE = "1";
  for (const [what, file, script] of [
    ["test", TEST_MANIFEST, "test-compare/extract-ruby-tests.rb"],
    ["api", API_MANIFEST, "api-compare/extract-ruby-api.rb"],
  ]) {
    if (refresh) await fs.rm(path.join(root, file), { force: true });
    else if ((await mtimeMs(root, file)) !== null) continue;
    console.error(`==> rails:find: building ${what} manifest (one-time)…`);
    const gate = { id: what, after: [], runs: [script] };
    for (const command of commandsOf(gate, null, [], await extractionCaches())) {
      const env = { ...process.env, ...command.env };
      const options: SpawnSyncOptions = { cwd: root, env, stdio: ["ignore", 2, 2] };
      const result = spawnSync(command.cmd, command.args, options);
      if (result.status !== 0) throw result.error ?? new Error(`${script} failed`);
    }
  }
}

/** One lookup from the command line, as `command`; `--json` prints the {@link FindOutput}. */
export async function lookup(
  argv: string[],
  { command, usage }: { command: string; usage: string },
  root: string = ROOT_DIR,
): Promise<number> {
  const query = argv
    .filter((a) => !["--all", "--refresh", "--json"].includes(a))
    .join(" ")
    .trim();
  if (!query) {
    console.error(`usage: ${command} ${usage}`);
    return 2;
  }
  if (root === ROOT_DIR) await ensureManifests(root, argv.includes("--refresh"));
  const found = await railsFind(root, query, { all: argv.includes("--all") });
  const { results, exactOnly, suppressed, stale } = found;
  if (argv.includes("--json")) {
    console.log(JSON.stringify(found, null, 2));
    return results.length === 0 ? 1 : 0;
  }
  if (results.length === 0) {
    console.error(`no matches for "${query}" (index or grep)`);
    return 1;
  }
  console.log(render(results));
  if (suppressed > 0) {
    const why = exactOnly ? "substring/capped" : "capped";
    console.log(`\n… ${suppressed} more (${why}) — re-run with --all to see them`);
  }
  if (stale.length > 0) {
    console.error(
      `\n! stale index (older than vendor lockfile): ${stale.join(", ")}\n` +
        `  file:line may be outdated — rebuild with '${command} --refresh <query>'`,
    );
  }
  return 0;
}

export async function main(argv: string[]): Promise<number> {
  return lookup(argv, {
    command: "pnpm rails:find",
    usage: "[--all] [--refresh] <test-name | method | constant | token>",
  });
}
