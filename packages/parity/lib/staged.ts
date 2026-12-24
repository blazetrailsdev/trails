import { execFileSync, spawnSync } from "child_process";
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { isReleaseVersion } from "./release-version.js";
import { SOURCES, sourceRoot, VENDOR_DIR } from "./vendored.js";
import type { UpstreamSource } from "./vendored-sources.js";
import {
  isTrails,
  packageDir,
  type HookCommand,
  type ParityPackage,
  type StagedGenerator,
} from "./config.js";
import { ROOT_DIR, parityConfig } from "./root.js";

const RECORD = path.join(ROOT_DIR, parityConfig.constantResidue ?? "parity/constant-residue.json");

export const description = "regenerate and stage the generated files a commit's changes feed";

const TABLES_RE =
  /^(packages\/parity\/lib\/conventions\.ts|parity\/conventions\.ts|(packages\/[^/]+\/)?parity\.config\.ts|vendor\/sources\.ts)$/;

/** The package of a one-gem repository, whose source tree is at the root. */
export type RootGem = Pick<ParityPackage, "name" | "tsRoot">;

const ROOT_GEM = parityConfig.packages.find((pkg) => packageDir(pkg) === ".");

/** The source tree of the package `dir`, with a trailing slash. */
function sourceTree(dir: string, gem?: RootGem): string {
  return dir === gem?.name ? `${gem.tsRoot.replace(/\/$/, "")}/` : `packages/${dir}/lib/`;
}

/** The package whose source tree holds the hand-written module `file`. */
function sourceDir(file: string, gem?: RootGem): string | undefined {
  if (!file.endsWith(".ts") || /\.(d|generated)\.ts$/.test(file)) return undefined;
  if (gem && file.startsWith(sourceTree(gem.name, gem))) return gem.name;
  return /^packages\/([^/]+)\/lib\//.exec(file)?.[1];
}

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
  /** The config's generators whose input the commit changes. */
  generators: readonly StagedGenerator[];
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

export function plan(
  files: readonly StagedFile[],
  compared: ReadonlySet<string>,
  generators: readonly StagedGenerator[],
  gem?: RootGem,
): Regeneration {
  const tables = new Set<string>();
  const records = new Set<string>();
  for (const file of files) {
    const dir = sourceDir(file.path, gem);
    if (dir === undefined || !compared.has(dir)) continue;
    if (!file.before || !file.after || changes(file, CONSTANTS_RE)) records.add(dir);
    else if (changes(file, RELATIVE_RE)) tables.add(dir);
  }
  return {
    generators: generators.filter(({ inputs }) =>
      files.some((f) => inputs.test(f.path) && !isReleaseVersion(f.path, f.before, f.after)),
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
      (sourceDir(file, ROOT_GEM) !== undefined || /(^|\/)package\.json$/.test(file)) &&
      status !== absent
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
  gem?: RootGem,
): string[] {
  const dirs = [...todo.tables, ...todo.records];
  return [...after.keys()].filter((file) => {
    const table = dirs.some((dir) => file.startsWith(sourceTree(dir, gem)));
    const whole =
      todo.generators.some(({ outputs }) => outputs.test(file)) ||
      (todo.records.length > 0 && file.endsWith("/constant-residue.json")) ||
      (table && file.endsWith(".generated.ts"));
    if (whole) return true;
    if (!table && !todo.generators.some(({ edits }) => edits?.test(file))) return false;
    if (before.get(file) === after.get(file)) return false;
    if (before.has(file))
      throw new Error(`staged: ${file} was regenerated over its unstaged edits: stage it yourself`);
    return true;
  });
}

/**
 * The arguments of each `class-paths` run `todo` needs. The records are one run,
 * since a run that writes a seat leaves `ts-api.json` too old for the next to pair from.
 */
export function classPathsRuns({
  tables,
  records,
}: Pick<Regeneration, "tables" | "records">): string[][] {
  const named = (dirs: string[]) => dirs.flatMap((dir) => ["--package", dir]);
  return [
    ...(records.length > 0 ? [named(records)] : []),
    ...(tables.length > 0 ? [["--walk", ...named(tables)]] : []),
  ];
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

function run([cmd, ...args]: HookCommand, fix = [cmd, ...args].join(" ")): void {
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

const gate = (name: string): string =>
  isTrails(ROOT_DIR) ? `pnpm parity:${name}` : `pnpm exec parity ${name}`;

/**
 * Regenerates and stages each generated file whose input the commit changes: the
 * outputs of the config's `hooks.generators`, and the
 * constant tables. An added or removed class, constant or namespace also changes
 * `constant-residue.json`, whose pairing needs a current build. A generator that
 * fails fails the commit and names its command. A vendored clone this
 * worktree lacks is linked before a generator that reads `vendor/`, or fails the commit
 * where the config names no `hooks.linkVendor`. Tables a convention or config change may stale in
 * every package are named and left, since rewriting them all takes minutes. The generators read the working
 * tree, so a partially staged input is read whole.
 */
export async function main(): Promise<void> {
  const files = stagedFiles();
  const hooks = parityConfig.hooks ?? {};
  const compared = new Set(
    existsSync(RECORD) ? Object.keys(JSON.parse(readFileSync(RECORD, "utf8")) as object) : [],
  );
  const dirs = files.map((f) => sourceDir(f.path, ROOT_GEM));
  if (dirs.some((dir) => dir !== undefined && !compared.has(dir))) {
    const { DIR_TO_PACKAGES, PACKAGES } = await import("./api-compare/config.js");
    for (const [dir, units] of Object.entries(DIR_TO_PACKAGES))
      if (units.some((unit) => PACKAGES.includes(unit))) compared.add(dir);
  }
  const todo = plan(files, compared, hooks.generators ?? [], ROOT_GEM);
  const tabled = todo.tables.length + todo.records.length > 0;
  if (todo.generators.length === 0 && !tabled) return;
  const before = unstaged();
  const parity = path.join(import.meta.dirname, "../bin/parity.js");
  for (const generator of todo.generators.filter((g) => !g.readsVendor)) run(generator.run);
  const readsVendor = tabled || todo.generators.some((g) => g.readsVendor);
  const missing = readsVendor ? missingClones(SOURCES, existsSync) : [];
  if (missing.length > 0) {
    const lacks = `this worktree's vendor/ lacks ${missing.join(", ")}`;
    if (hooks.linkVendor === undefined)
      throw new Error(`staged: ${lacks}: run \`pnpm exec parity vendor:fetch\` and commit again`);
    console.log(`staged: ${lacks}`);
    run(hooks.linkVendor);
  }
  for (const generator of todo.generators.filter((g) => g.readsVendor)) run(generator.run);
  if (tabled) run(["node", parity, "api:ruby-extract"], gate("api"));
  if (todo.records.length > 0) {
    if (hooks.typecheck) run(hooks.typecheck);
    const { DIR_TO_PACKAGES } = await import("./api-compare/config.js");
    const { main: extractTsApi } = await import("./api-compare/extract-ts-api.js");
    const started = performance.now();
    await extractTsApi(todo.records.flatMap((dir) => DIR_TO_PACKAGES[dir] ?? []));
    if (process.env.HOOK_TIMING)
      console.error(`hook-timing: extract-ts-api ${Math.round(performance.now() - started)}ms`);
  }
  for (const args of classPathsRuns(todo)) {
    run(["node", parity, "class-paths", ...args], gate(`class-paths ${args.join(" ")}`));
  }
  const written = toStage(todo, before, unstaged(), ROOT_GEM);
  if (written.length > 0) {
    git("add", "--", ...written);
    console.log(`staged: regenerated and staged ${written.join(", ")}`);
  }
  if (todo.staleTables)
    console.log(
      "staged: this commit may stale any package's constant tables and constant-residue.json. " +
        `Run \`${gate("api")}\`, then \`${gate("class-paths")}\`, and commit what it writes.`,
    );
}
