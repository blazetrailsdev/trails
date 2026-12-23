import { execFileSync, spawnSync } from "child_process";
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { isReleaseVersion } from "./release-version.js";
import { SOURCES, sourceRoot, VENDOR_DIR } from "./vendored.js";
import type { UpstreamSource } from "./vendored-sources.js";
import { ROOT_DIR, parityConfig } from "./root.js";

const RECORD = path.join(ROOT_DIR, parityConfig.constantResidue ?? "parity/constant-residue.json");

export const description = "regenerate and stage the generated files a commit's changes feed";

const CONVENTIONS_RE =
  /^(packages\/parity\/lib\/conventions\.ts|parity\/conventions\.ts|parity\.config\.ts|packages\/[^/]+\/parity\.config\.ts)$/;

const TABLES_RE = new RegExp(`${CONVENTIONS_RE.source}|^vendor\\/sources\\.ts$`);

/** The `papers` gate of ci.yml's `changes` job. */
export const PAPERS_RE =
  /(^|\/)(package\.json|pnpm-lock\.yaml|LICENSE[^/]*|NOTICE|papers\.lock\.json)$|^vendor\/sources\.(ts|lock\.json)$|^parity\.config\.ts$|^packages\/[^/]+\/parity\.config\.ts$|^scripts\/papers\//;

const LIB_RE = /^packages\/([^/]+)\/lib\/.+(?<!\.d|\.generated)\.ts$/;
const CONSTANTS_RE =
  /^\s*export\s+(?:(?:default\s+)?(?:(?:abstract\s+)?class|const|namespace)\s+\w+|\{[^}]*\}[^;\n]*|\*[^;\n]*)/gm;
const RELATIVE_RE = /(?:\bfrom|^\s*import)\s+["']\.[^"']*["']/gm;

export interface StagedFile {
  path: string;
  /** Its text at HEAD, "" for an added file. */
  before: string;
  /** Its staged text, "" for a deleted file. */
  after: string;
}

export interface Regeneration {
  conventions: boolean;
  papers: boolean;
  /** Package directories whose tables are rewritten from the walk. */
  tables: string[];
  /** Package directories whose record is rewritten from the pairing first. */
  records: string[];
  /** Whether a change may stale every package's tables, which a commit does not rewrite. */
  staleTables: boolean;
}

function changes(file: StagedFile, re: RegExp): boolean {
  const read = (text: string): string => [...text.matchAll(re)].map(String).sort().join("\n");
  return read(file.before) !== read(file.after);
}

export function plan(files: readonly StagedFile[], compared: ReadonlySet<string>): Regeneration {
  const tables = new Set<string>();
  const records = new Set<string>();
  for (const file of files) {
    const dir = LIB_RE.exec(file.path)?.[1];
    if (dir === undefined || !compared.has(dir)) continue;
    if (!file.before || !file.after || changes(file, CONSTANTS_RE)) records.add(dir);
    else if (changes(file, RELATIVE_RE)) tables.add(dir);
  }
  return {
    conventions: files.some((f) => CONVENTIONS_RE.test(f.path)),
    papers: files.some(
      (f) => PAPERS_RE.test(f.path) && !isReleaseVersion(f.path, f.before, f.after),
    ),
    tables: [...tables].filter((dir) => !records.has(dir)).sort(),
    records: [...records].sort(),
    staleTables: files.some((f) => TABLES_RE.test(f.path)),
  };
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 1 << 28 });
}

function stagedFiles(): StagedFile[] {
  const fields = git("diff", "--cached", "--name-status", "--no-renames", "-z").split("\0");
  const files: StagedFile[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [status, file] = [fields[i], fields[i + 1]];
    const read = (rev: string, absent: string): string =>
      (LIB_RE.test(file) || /(^|\/)package\.json$/.test(file)) && status !== absent
        ? git("show", `${rev}:${file}`)
        : "";
    files.push({ path: file, before: read("HEAD", "A"), after: read("", "D") });
  }
  return files;
}

function unstaged(): Map<string, string> {
  const out =
    git("diff", "--name-only", "-z") + git("ls-files", "-z", "--others", "--exclude-standard");
  return new Map(
    out
      .split("\0")
      .filter(Boolean)
      .map((file) => {
        const at = path.join(ROOT_DIR, file);
        const text = existsSync(at) ? readFileSync(at) : "";
        return [file, createHash("sha1").update(text).digest("hex")];
      }),
  );
}

/**
 * The files to stage after `todo`'s generators ran, from the content hash of each
 * unstaged file before and after. A file wholly written by one of them is staged
 * whenever it is unstaged. A module that ends in a generated block is staged only if it
 * had no unstaged edits; one that had them and was rewritten throws.
 */
export function toStage(
  todo: Regeneration,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): string[] {
  const dirs = [...todo.tables, ...todo.records];
  return [...after.keys()].filter((file) => {
    const table = dirs.some((dir) => file.startsWith(`packages/${dir}/lib/`));
    const whole =
      (todo.conventions && file === "docs/ruby-ts-conventions.md") ||
      (todo.papers && /^(papers\.lock\.json|LICENSES\.md)$/.test(file)) ||
      (todo.records.length > 0 && file.endsWith("/constant-residue.json")) ||
      (table && file.endsWith(".generated.ts"));
    if (whole) return true;
    if (!table && !(todo.papers && /(^|\/)(NOTICE|package\.json)$/.test(file))) return false;
    if (before.get(file) === after.get(file)) return false;
    if (before.has(file))
      throw new Error(`staged: ${file} was regenerated over its unstaged edits: stage it yourself`);
    return true;
  });
}

/** The `vendor/` clones `sources` names that `exists` does not find. */
export function missingClones(
  sources: readonly UpstreamSource[],
  exists: (file: string) => boolean,
): string[] {
  return sources
    .filter((source) => !exists(sourceRoot(source)))
    .map((source) => path.relative(VENDOR_DIR, sourceRoot(source)));
}

function run(fix: string, cmd: string, ...args: string[]): void {
  console.log(`staged: ${fix}`);
  const started = performance.now();
  const { status, stdout } = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (process.env.HOOK_TIMING)
    console.error(`hook-timing: ${fix} ${Math.round(performance.now() - started)}ms`);
  if (status !== 0)
    throw new Error(
      `${stdout}\nstaged: this commit changes the input of a generated file, and regenerating it failed. Run \`${fix}\`, stage what it writes, and commit again.`,
    );
}

/**
 * Regenerates and stages each generated file whose input the commit changes:
 * `docs/ruby-ts-conventions.md`, `papers.lock.json` with `LICENSES.md`, and the
 * constant tables. An added or removed class, constant or namespace also changes
 * `constant-residue.json`, whose pairing needs a current build. A generator that
 * fails fails the commit and names its command. A vendored clone this
 * worktree lacks is linked before a generator that reads `vendor/`. Tables a convention or config change may stale in
 * every package are named and left, since rewriting them all takes minutes. The generators read the working
 * tree, so a partially staged input is read whole.
 */
export async function main(): Promise<void> {
  const files = stagedFiles();
  const compared = new Set(Object.keys(JSON.parse(readFileSync(RECORD, "utf8")) as object));
  if (files.some((f) => !compared.has(LIB_RE.exec(f.path)?.[1] ?? "") && LIB_RE.test(f.path))) {
    const { DIR_TO_PACKAGES, PACKAGES } = await import("./api-compare/config.js");
    for (const [dir, units] of Object.entries(DIR_TO_PACKAGES))
      if (units.some((unit) => PACKAGES.includes(unit))) compared.add(dir);
  }
  const todo = plan(files, compared);
  if (!todo.conventions && !todo.papers && todo.tables.length + todo.records.length === 0) return;
  const before = unstaged();
  const parity = path.join(ROOT_DIR, "packages/parity/bin/parity.js");
  if (todo.conventions)
    run("pnpm parity:api:conventions", "node", parity, "parity:api:conventions");
  const readsVendor = todo.papers || todo.tables.length + todo.records.length > 0;
  const missing = readsVendor ? missingClones(SOURCES, existsSync) : [];
  if (missing.length > 0) {
    console.log(`staged: this worktree's vendor/ lacks ${missing.join(", ")}`);
    run("pnpm vendor:link", "bash", "scripts/link-vendor.sh");
  }
  if (todo.papers) run("pnpm papers --write", "pnpm", "papers", "--write");
  if (todo.tables.length + todo.records.length > 0)
    run("pnpm parity:api", "node", parity, "api:ruby-extract");
  if (todo.records.length > 0) {
    run("pnpm typecheck", "node", "scripts/typecheck.mjs");
    const { DIR_TO_PACKAGES } = await import("./api-compare/config.js");
    const { main: extractTsApi } = await import("./api-compare/extract-ts-api.js");
    const started = performance.now();
    await extractTsApi(todo.records.flatMap((dir) => DIR_TO_PACKAGES[dir] ?? []));
    if (process.env.HOOK_TIMING)
      console.error(`hook-timing: extract-ts-api ${Math.round(performance.now() - started)}ms`);
  }
  for (const dir of [...todo.records, ...todo.tables]) {
    const args = [...(todo.records.includes(dir) ? ["--record"] : []), "--package", dir];
    run(
      `pnpm parity:class-paths ${args.join(" ")}`,
      "node",
      ...[parity, "class-paths"].concat(args),
    );
  }
  const written = toStage(todo, before, unstaged());
  if (written.length > 0) {
    git("add", "--", ...written);
    console.log(`staged: regenerated and staged ${written.join(", ")}`);
  }
  if (todo.staleTables)
    console.log(
      "staged: this commit may stale any package's constant tables and constant-residue.json. " +
        "Run `pnpm parity:api`, then `pnpm parity:class-paths --record`, and commit what it writes.",
    );
}
