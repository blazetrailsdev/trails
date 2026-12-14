/**
 * `parity staged`, the pre-commit hook's second step: regenerates each generated
 * file whose input the commit changes, and stages it.
 *
 * - `docs/ruby-ts-conventions.md`, and `papers.lock.json` with `LICENSES.md`.
 * - The constant tables. An edited import or re-export can move a class between
 *   tables, so it rewrites the package's tables from the walk. An added, removed
 *   or renamed class, constant or namespace also changes `constant-residue.json`, whose pairing needs a
 *   current build.
 *
 * A generator that fails fails the commit and names its command. The generators
 * read the working tree, so a partially staged input is read whole. CI's gates
 * over the same files are unchanged.
 */
import { execFileSync, spawnSync } from "child_process";
import { readFileSync } from "fs";
import * as path from "path";

const ROOT_DIR = path.resolve(import.meta.dirname, "../../..");
const RECORD = path.join(import.meta.dirname, "api-compare/constant-residue.json");

export const description = "regenerate and stage the generated files a commit's changes feed";

const CONVENTIONS_RE =
  /^(packages\/parity\/lib\/conventions\.ts|parity\/conventions\.ts|parity\.config\.ts|packages\/[^/]+\/parity\.config\.ts)$/;

/** Staged even when the author had already regenerated it and left it unstaged. */
const GENERATED_RE =
  /(constants[^/]*\.generated\.ts|constant-residue\.json|ruby-ts-conventions\.md|papers\.lock\.json|LICENSES\.md)$/;

/** The `papers` gate of ci.yml's `changes` job. */
export const PAPERS_RE =
  /(^|\/)(package\.json|pnpm-lock\.yaml|LICENSE[^/]*|NOTICE|papers\.lock\.json)$|^vendor\/sources\.(ts|lock\.json)$|^parity\.config\.ts$|^packages\/[^/]+\/parity\.config\.ts$|^scripts\/papers\//;

const LIB_RE = /^packages\/([^/]+)\/lib\/.+(?<!\.d|\.generated)\.ts$/;
/** A line that adds or removes what a constant can name: a function or a type is neither. */
const EXPORT_LINE =
  /^[-+]\s*export\s+(?:default\s+)?(?:(?:abstract\s+)?class\b|const\b|namespace\b|\{|\*)/m;
const IMPORT_LINE = /^[-+].*(\bfrom\s+["']\.|\bimport\s+["']\.)/m;

export interface StagedFile {
  path: string;
  /** Whether the commit adds, deletes or renames the file. */
  moved: boolean;
  /** Its staged `-U0` diff. */
  diff: string;
}

export interface Regeneration {
  conventions: boolean;
  papers: boolean;
  /** Package directories whose tables are rewritten from the walk. */
  tables: string[];
  /** Package directories whose record is rewritten from the pairing first. */
  records: string[];
}

export function plan(files: readonly StagedFile[], recorded: ReadonlySet<string>): Regeneration {
  const tables = new Set<string>();
  const records = new Set<string>();
  for (const file of files) {
    const dir = LIB_RE.exec(file.path)?.[1];
    if (dir === undefined || !recorded.has(dir)) continue;
    if (file.moved || EXPORT_LINE.test(file.diff)) records.add(dir);
    else if (IMPORT_LINE.test(file.diff)) tables.add(dir);
  }
  return {
    conventions: files.some((f) => CONVENTIONS_RE.test(f.path)),
    papers: files.some((f) => PAPERS_RE.test(f.path)),
    tables: [...tables].filter((dir) => !records.has(dir)).sort(),
    records: [...records].sort(),
  };
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 1 << 28 });
}

function stagedFiles(): StagedFile[] {
  const fields = git("diff", "--cached", "--name-status", "--no-renames", "-z").split("\0");
  const files: StagedFile[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const file = fields[i + 1];
    const moved = fields[i] !== "M";
    const diff = LIB_RE.test(file) && !moved ? git("diff", "--cached", "-U0", "--", file) : "";
    files.push({ path: file, moved, diff });
  }
  return files;
}

/** The files that differ from the index, untracked ones included. */
function unstaged(): Set<string> {
  return new Set(
    [git("diff", "--name-only", "-z"), git("ls-files", "-z", "--others", "--exclude-standard")]
      .flatMap((out) => out.split("\0"))
      .filter(Boolean),
  );
}

/** Runs `cmd`, or throws naming the command that fixes it by hand. */
function run(fix: string, cmd: string, ...args: string[]): void {
  console.log(`staged: ${fix}`);
  const { status, stdout } = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (status !== 0)
    throw new Error(
      `${stdout}\nstaged: this commit changes the input of a generated file, and regenerating it failed. Run \`${fix}\`, stage what it writes, and commit again.`,
    );
}

export async function main(): Promise<void> {
  const recorded = new Set(Object.keys(JSON.parse(readFileSync(RECORD, "utf8")) as object));
  const todo = plan(stagedFiles(), recorded);
  const before = unstaged();
  const parity = path.join(ROOT_DIR, "packages/parity/bin/parity.js");
  if (todo.conventions)
    run("pnpm parity:api:conventions", "node", parity, "parity:api:conventions");
  if (todo.papers) run("pnpm papers --write", "pnpm", "papers", "--write");
  if (todo.tables.length + todo.records.length > 0)
    run("pnpm parity:api", "node", parity, "api:ruby-extract");
  if (todo.records.length > 0) {
    run("pnpm typecheck", "node", "scripts/typecheck.mjs");
    const { DIR_TO_PACKAGES } = await import("./api-compare/config.js");
    const { main: extractTsApi } = await import("./api-compare/extract-ts-api.js");
    await extractTsApi(todo.records.flatMap((dir) => DIR_TO_PACKAGES[dir] ?? []));
  }
  for (const dir of [...todo.records, ...todo.tables]) {
    const args = [...(todo.records.includes(dir) ? ["--record"] : []), "--package", dir];
    run(
      `pnpm parity:class-paths ${args.join(" ")}`,
      "node",
      ...[parity, "class-paths"].concat(args),
    );
  }
  const written = [...unstaged()].filter((f) => !before.has(f) || GENERATED_RE.test(f));
  if (written.length === 0) return;
  git("add", "--", ...written);
  console.log(`staged: regenerated and staged ${written.join(", ")}`);
}
