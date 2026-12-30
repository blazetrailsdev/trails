/**
 * The one canonical on-disk form for the hand-editable JSON baselines the
 * api-compare gates own (the split
 * call-mismatches-exclude/ tree, packages/<pkg>/parity/body-pins.json): 2-space
 * `JSON.stringify` plus a trailing newline, with non-ASCII written LITERALLY
 * as UTF-8 — never as `\uXXXX` escapes.
 *
 * `JSON.stringify` already emits non-ASCII literally, so this is what the
 * writers have always produced; the rule is written down (and enforced by
 * reportNonCanonicalBaselines) because the two encodings round-trip to the
 * same DATA but not the same BYTES. Three files had landed with escaped
 * em-dashes in their `reason` prose, so every `--write` reseed silently
 * re-encoded them: the reseeding agent's diff touched unrelated packages'
 * baselines and buried the real signal (the removed entries) in line noise.
 *
 * Baselines written through `writeJsonManifest` (schema-compare) are excluded:
 * prettier owns their formatting, and prettier likewise leaves non-ASCII
 * literal.
 *
 * Hard rules: no node:* imports, no process.*, async fs.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { isDeepStrictEqual } from "util";
import {
  packageDir,
  packageRegisterDir,
  packageRubyNamespaces,
  type ParityConfig,
} from "../config.js";
import { ROOT_DIR } from "./config.js";

export function serializeBaseline(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

/**
 * Recursively list *.json files under `dir` as absolute paths (empty if the
 * directory does not exist yet). Shared by every SPLIT baseline that mirrors
 * the source tree — the exclude entries and the unreviewed marks — so
 * the two trees are walked by one implementation and cannot drift apart.
 */
export async function listJsonFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  let dirents;
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return out;
    throw e;
  }
  for (const d of dirents) {
    const full = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...(await listJsonFiles(full)));
    else if (d.name.endsWith(".json")) out.push(full);
  }
  return out;
}

/**
 * The config-relative register directory of the package that ports register
 * key `key`: the package whose `rubyNamespaces` (else its `name`) holds it.
 */
export function registerDirOfKey(key: string, config: ParityConfig): string {
  const pkg = config.packages.find((p) => packageRubyNamespaces(p).includes(key));
  if (pkg === undefined) throw new Error(`no parity package ports register key ${key}`);
  return packageRegisterDir(pkg);
}

/**
 * Every package's `packageRegisterDir`/`<register>` directory, one per
 * distinct directory the loaded config names (RFC 0272). A register shard keeps its
 * `<package>/<tsFile .ts→.json>` path under the `packageRegisterDir` of the
 * package that ports `<package>` ({@link registerDirOfKey}).
 */
export function packageRegisterDirs(
  register: string,
  config: ParityConfig,
  root: string = ROOT_DIR,
): string[] {
  const homes = new Set(config.packages.map((p) => packageRegisterDir(p)));
  return [...homes].sort().map((home) => path.join(root, home, register));
}

/**
 * The `<gate>-mark.json` of each register directory that holds one, plus the
 * root `parity/` one for a bucket no package ports.
 */
function packageMarkFiles(gate: string, config: ParityConfig, root: string): string[] {
  const dirs = Object.keys(config.marks)
    .filter((dir) => config.marks[dir]!.includes(gate))
    .sort();
  return [...new Set([...dirs, "parity"])].map((dir) => path.join(root, dir, `${gate}-mark.json`));
}

/**
 * The `<gate>-mark.json` that holds `key`, a package name, Ruby namespace or
 * `packages/<dir>` name: its package's, else the root `parity/` one.
 */
function packageMarkFileOf(gate: string, key: string, config: ParityConfig, root: string): string {
  const pkg =
    config.packages.find((p) => p.name === key) ??
    config.packages.find((p) => packageRubyNamespaces(p).includes(key)) ??
    config.packages.find((p) => packageDir(p) === `packages/${key}`);
  return path.join(
    root,
    pkg === undefined ? "parity" : packageRegisterDir(pkg),
    `${gate}-mark.json`,
  );
}

async function readMarkFile<V>(file: string): Promise<Record<string, V>> {
  try {
    return JSON.parse(await fs.readFile(file, "utf-8")) as Record<string, V>;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isCount = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) >= 0;

export const isCounts = (value: unknown): value is Record<string, number> =>
  isObject(value) && Object.values(value).every(isCount);

/** Holds a count under each of `required`, and under any of `optional`, and nothing else. */
export const isCountsOver =
  <O extends string, R extends string = never>(
    optional: readonly O[],
    required: readonly R[] = [],
  ) =>
  (value: unknown): value is Record<R, number> & Partial<Record<O, number>> =>
    isCounts(value) &&
    required.every((key) => Object.hasOwn(value, key)) &&
    Object.keys(value).every((key) => [...required, ...optional].some((k) => k === key));

export const isFileCounts = (
  value: unknown,
): value is { total: number; byFile: Record<string, number> } =>
  isObject(value) &&
  Object.keys(value).length === 2 &&
  isCount(value.total) &&
  isCounts(value.byFile);

/**
 * Gate `gate`'s mark: every package's `<gate>-mark.json`, merged, keys sorted.
 * A key held by a file other than its own, or by two files, throws, and so does a
 * value `isMark` refuses: a comparison with one is always false, so its gate would pass.
 */
export async function readPackageMarks<V>(
  gate: string,
  isMark: (value: unknown) => value is V,
  config: ParityConfig,
  root: string = ROOT_DIR,
): Promise<Record<string, V>> {
  const merged: Record<string, V> = {};
  for (const file of packageMarkFiles(gate, config, root)) {
    for (const [key, value] of Object.entries(await readMarkFile<unknown>(file))) {
      if (Object.hasOwn(merged, key)) throw new Error(`${file}: ${gate} mark ${key} is held twice`);
      const home = packageMarkFileOf(gate, key, config, root);
      if (home !== file) throw new Error(`${file}: ${gate} mark ${key} belongs in ${home}`);
      if (!isMark(value))
        throw new Error(
          `${file}: ${gate} mark ${key} has the wrong shape: ${JSON.stringify(value)}`,
        );
      merged[key] = value;
    }
  }
  return Object.fromEntries(
    Object.keys(merged)
      .sort()
      .map((key) => [key, merged[key]]),
  );
}

/**
 * Writes each key of `marks` into its package's `<gate>-mark.json`. A key in
 * `governed` that `marks` no longer holds is retired; every other key is kept,
 * so a scoped `--tighten` leaves every other package's mark as it was. A file
 * whose marks do not change is not written, since prettier has more than one form
 * for the same marks. A file left with no key is removed. The caller's only-shrink check runs before it.
 */
export async function writePackageMarks<V>(
  gate: string,
  marks: Record<string, V>,
  config: ParityConfig,
  governed: readonly string[] = Object.keys(marks),
  root: string = ROOT_DIR,
): Promise<void> {
  const byFile = new Map<string, Record<string, V>>();
  for (const key of [...governed, ...Object.keys(marks)]) {
    const file = packageMarkFileOf(gate, key, config, root);
    const rows = byFile.get(file) ?? {};
    if (Object.hasOwn(marks, key)) rows[key] = marks[key];
    byFile.set(file, rows);
  }
  for (const [file, rows] of byFile) {
    const held = await readMarkFile<V>(file);
    const next: Record<string, V> = { ...held, ...rows };
    for (const key of governed) if (!Object.hasOwn(marks, key)) delete next[key];
    if (Object.keys(held).length > 0 && isDeepStrictEqual(next, held)) continue;
    if (Object.keys(next).length === 0) {
      await fs.rm(file, { force: true });
      continue;
    }
    const sorted = Object.fromEntries(
      Object.keys(next)
        .sort()
        .map((key) => [key, next[key]]),
    );
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, serializeBaseline(sorted));
  }
}

/**
 * Every *.json shard under each register directory, with its path relative to
 * the directory that holds it: the `<package>/<tsFile .ts→.json>` key a split
 * register is read and written by.
 */
export async function listRegisterFiles(
  dirs: readonly string[],
  config: ParityConfig,
  root: string = ROOT_DIR,
): Promise<{ dir: string; rel: string; file: string }[]> {
  const out: { dir: string; rel: string; file: string }[] = [];
  for (const dir of dirs) {
    for (const file of await listJsonFiles(dir)) {
      const rel = path.relative(dir, file);
      if (registerDirFor(rel, dirs, config, root) !== dir) {
        throw new Error(`${file}: shard for ${rel} is outside its package's register directory`);
      }
      out.push({ dir, rel, file });
    }
  }
  return out.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

/**
 * The register directory a `<package>/…` shard is written under: the one in
 * `dirs` whose parent is exactly `root`/`packageRegisterDir` of the key's
 * package, or the only directory given, which then holds every package.
 */
export function registerDirFor(
  rel: string,
  dirs: readonly string[],
  config: ParityConfig,
  root: string = ROOT_DIR,
): string {
  if (dirs.length === 1) return dirs[0];
  const home = path.join(root, registerDirOfKey(rel.split(path.sep)[0], config));
  const found = dirs.find((d) => path.dirname(d) === home);
  if (found === undefined) throw new Error(`no register directory for ${rel} under ${home}`);
  return found;
}

/**
 * Recursively remove empty subdirectories under `dir` (keeps `dir` itself), so
 * a split tree that lost its last file for a source leaves no empty chain
 * behind. Returns whether `dir` itself ended up empty.
 */
export async function pruneEmptyDirs(dir: string): Promise<boolean> {
  let dirents;
  try {
    dirents = await fs.readdir(dir, { withFileTypes: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw e;
  }
  let empty = true;
  for (const d of dirents) {
    if (d.isDirectory()) {
      const sub = path.join(dir, d.name);
      if (await pruneEmptyDirs(sub)) await fs.rmdir(sub);
      else empty = false;
    } else {
      empty = false;
    }
  }
  return empty;
}

// Baseline files whose bytes are not the canonical serialization of their own
// contents — i.e. exactly the files a no-op `--write` would rewrite.
export async function findNonCanonicalBaselines(files: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    const text = await fs.readFile(f, "utf-8");
    if (serializeBaseline(JSON.parse(text)) !== text) out.push(f);
  }
  return out;
}

/**
 * Baseline files that hold no rows at all (`[]`). The split writers never emit
 * one — `writeSplitBaseline` DELETES a shard whose entries all converged — so a
 * committed empty shard makes the mandatory reseed-drift check report a diff
 * that has nothing to do with the caller's change, and CI's
 * `Ratchet baseline drift` step fails on it (RFC 0108;
 * `call-mismatches-exclude/activerecord/explain.json` was the instance).
 */
export async function findEmptyBaselines(files: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of files) {
    const value = JSON.parse(await fs.readFile(f, "utf-8")) as unknown;
    if (Array.isArray(value) && value.length === 0) out.push(f);
  }
  return out;
}

// Shared gate arm: fails when any baseline file holds no rows. Returns whether
// the caller should fail.
export async function reportEmptyBaselines(files: string[], label: string): Promise<boolean> {
  const empty = await findEmptyBaselines(files);
  if (empty.length === 0) return false;
  console.error(
    `\n${label}: ${empty.length} baseline file(s) hold no rows. The reseed ` +
      "deletes such a file, so a clean-tree `--write` reports a diff the " +
      "author did not cause — and the drift check is the one tool that says " +
      "whether a new row landed in the right shard. Delete them:\n",
  );
  for (const f of [...empty].sort()) console.error(`  ! ${path.relative(ROOT_DIR, f)}`);
  return true;
}

// Shared gate arm: fails when any baseline file is non-canonical, so escaped
// non-ASCII (or stray indentation) cannot re-enter and re-arm the churn trap.
// Returns whether the caller should fail.
export async function reportNonCanonicalBaselines(
  files: string[],
  label: string,
): Promise<boolean> {
  const bad = await findNonCanonicalBaselines(files);
  if (bad.length === 0) return false;
  console.error(
    `\n${label}: ${bad.length} baseline file(s) not in canonical JSON form ` +
      "(2-space indent, trailing newline, non-ASCII written literally rather " +
      "than as \\uXXXX escapes). Left as-is, every reseed would rewrite them " +
      "and bury the real diff in unrelated churn. Run `--write` to normalize:\n",
  );
  for (const f of [...bad].sort()) console.error(`  ! ${path.relative(ROOT_DIR, f)}`);
  return true;
}
