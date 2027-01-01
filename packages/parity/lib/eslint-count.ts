/**
 * The ESLint burndown count gate (RFC 0127).
 *
 * Counts, per file and per rule in {@link RULES}, the ESLint violations, and
 * fails when any file's count is above its count at the base ref, or a file
 * absent there has a non-zero count. It replaces the per-file exclude lists
 * those rules carried, which recorded only which files may break a rule,
 * never how many times. `eslint.config.mjs` holds the rules at `warn`, so a
 * grandfathered file lints clean; this gate is what makes a new violation red.
 *
 * The base is the tree itself (in CI the merge commit's first parent, i.e.
 * current `origin/main`), so nothing is committed: no list to seed, tighten
 * or conflict on, and a stale branch cannot undo a sibling's convergence.
 * Only files whose content differs from the base are linted, on both sides,
 * with the current config and rules: an identical file counts the same at
 * both, so it can never exceed.
 *
 * Hard rules: no node:* imports, no process.*, async fs only, no third-party
 * runtime deps. The entry point throws on failure, which is the exit status.
 */

import { execFile } from "child_process";
import { ESLint } from "eslint";
import { readFile } from "fs/promises";
import * as path from "path";
import { promisify } from "util";
import { PACKAGE_TREES, ROOT_PACKAGE_DIRS } from "./api-compare/config.js";
import { ROOT_DIR } from "./root.js";

export const description = "gate the ESLint burndown counts against a base ref";

export { ROOT_DIR };

const RENAMES = ["diff", "-M", "-l0", "--name-status", "--diff-filter=R"];

export const RULES = [
  "@typescript-eslint/no-explicit-any",
  "blazetrails/rails-error-parity",
  "blazetrails/no-standalone-associations",
  "blazetrails/no-double-cast",
  "blazetrails/no-explicit-any-disable",
];

/**
 * Arms held at zero whatever the base says: `rails-error-parity`'s
 * `inventedMessage` was never grandfathered, so its base count is always 0.
 */
export const ZERO_BASELINE = new Set(["blazetrails/rails-error-parity::inventedMessage"]);

const EXAMPLE_SOURCES = ["app", "config", "lib", "electron"].flatMap((dir) =>
  ["ts", "tsx", "tse"].map((ext) => `:(glob)examples/*/${dir}/**/*.${ext}`),
);

/** Violations per `<file>::<rule>` with a non-zero count. */
export type RuleCounts = Record<string, number>;

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await promisify(execFile)("git", args, { cwd, maxBuffer: 1 << 26 });
  return stdout;
}

function tally(
  counts: RuleCounts,
  file: string,
  messages: ESLint.LintResult["messages"],
  atBase = false,
): void {
  for (const m of messages) {
    if (!m.ruleId || !RULES.includes(m.ruleId)) continue;
    if (atBase && ZERO_BASELINE.has(`${m.ruleId}::${m.messageId}`)) continue;
    const key = `${file}::${m.ruleId}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
}

/** Source files whose working-tree content differs from `ref`, deletions excluded. */
export async function changedFiles(ref: string, cwd = ROOT_DIR): Promise<string[]> {
  const dirs = ["packages/*/src", "packages/*/lib", "packages/*/test", ...ROOT_PACKAGE_DIRS];
  const spec = ["--", ...dirs.map((dir) => `${dir}/*.ts`), ...EXAMPLE_SOURCES];
  const diffed = await git(["diff", "--name-only", "--diff-filter=d", ref, ...spec], cwd);
  const untracked = await git(["ls-files", "--others", "--exclude-standard", ...spec], cwd);
  return [...new Set(`${diffed}${untracked}`.split("\n").filter((f) => f !== ""))].sort();
}

function linter(cwd: string): ESLint {
  return new ESLint({
    cwd,
    ruleFilter: ({ ruleId }) => RULES.includes(ruleId),
    overrideConfig: {
      files: ["**/*.tse.ts"],
      languageOptions: { parserOptions: { projectService: false, project: null } },
    },
  });
}

function lintPath(file: string, cwd: string): string {
  return path.join(cwd, file.endsWith(".tse") ? `${file}.ts` : file);
}

/** The code of a template's tags, each text between two tags one `;`. */
export function templateCode(source: string): string {
  const tags = source.matchAll(/<%(?!%)(#?)[-=]*([^]*?)[-]?%>/g);
  return [...tags]
    .map(([, comment, code]) => (comment ? "" : code.replace(/^!\s*types:([^]*)!$/, "type _ =$1")))
    .join("\n;");
}

async function lintSource(
  eslint: ESLint,
  file: string,
  text: string,
  cwd: string,
): Promise<ESLint.LintResult["messages"]> {
  const isTemplate = file.endsWith(".tse");
  const filePath = lintPath(file, cwd);
  const code = isTemplate ? templateCode(text) : text;
  const messages = (await eslint.lintText(code, { filePath })).flatMap((r) => r.messages);
  const fatal = messages.find((m) => m.fatal);
  if (isTemplate && fatal) throw new Error(`${file}: ${fatal.message}`);
  return messages;
}

/** The working tree's counts over `files`. */
export async function measure(files: string[], cwd = ROOT_DIR): Promise<RuleCounts> {
  const counts: RuleCounts = {};
  if (files.length === 0) return counts;
  const eslint = linter(cwd);
  const [templates, sources] = [true, false].map((isTemplate) =>
    files.filter((file) => file.endsWith(".tse") === isTemplate),
  );
  const results = sources.length > 0 ? await eslint.lintFiles(sources) : [];
  for (const r of results) tally(counts, path.relative(cwd, r.filePath), r.messages);
  for (const file of templates) {
    const text = await readFile(path.join(cwd, file), "utf-8");
    tally(counts, file, await lintSource(eslint, file, text, cwd));
  }
  return counts;
}

/** The counts of `files` as they stand at `ref`, linted under their current paths. */
export async function measureAt(ref: string, files: string[], cwd = ROOT_DIR): Promise<RuleCounts> {
  const eslint = linter(cwd);
  const present = new Set(
    (
      await git(["ls-tree", "-r", "--name-only", ref, "--", ...PACKAGE_TREES, "examples"], cwd)
    ).split("\n"),
  );
  const movedFromSrc = new Map<string, string>();
  for (const line of (await git([...RENAMES, ref, "--", ...PACKAGE_TREES], cwd)).split("\n")) {
    const [status, from, to] = line.split("\t");
    if (
      status?.startsWith("R") &&
      /^packages\/[^/]+\/src\//.test(from) &&
      !/^packages\/[^/]+\/src\//.test(to)
    )
      movedFromSrc.set(to, from);
  }
  const counts: RuleCounts = {};
  for (const file of files) {
    const atRef = present.has(file) ? file : movedFromSrc.get(file);
    if (atRef === undefined || !present.has(atRef)) continue;
    const text = await git(["show", `${ref}:${atRef}`], cwd);
    if (await eslint.isPathIgnored(lintPath(file, cwd))) continue;
    tally(counts, file, await lintSource(eslint, file, text, cwd), true);
  }
  return counts;
}

export function total(counts: RuleCounts): number {
  return Object.values(counts).reduce((a, b) => a + b, 0);
}

export interface Exceedance {
  key: string;
  base: number;
  current: number;
}

/** Keys whose count grew past the base; a key absent at the base counts 0 there. */
export function exceedances(base: RuleCounts, current: RuleCounts): Exceedance[] {
  return Object.keys(current)
    .sort()
    .filter((key) => current[key] > (base[key] ?? 0))
    .map((key) => ({ key, base: base[key] ?? 0, current: current[key] }));
}

export async function main(argv: readonly string[] = [], cwd = ROOT_DIR): Promise<string> {
  const i = argv.indexOf("--base");
  if (i >= 0 && argv[i + 1] === undefined) throw new Error("usage: --base <ref>");
  const baseRef = i >= 0 ? argv[i + 1] : "origin/main";
  const ref = (await git(["rev-parse", baseRef], cwd)).trim();
  const files = await changedFiles(ref, cwd);
  const base = await measureAt(ref, files, cwd);
  const current = await measure(files, cwd);
  const grew = exceedances(base, current);
  if (grew.length > 0) {
    throw new Error(
      `eslint-count gate: ${grew.length} file/rule pair(s) above their count at ${baseRef} ` +
        `(${ref.slice(0, 10)}). Fix the new violations:\n` +
        grew.map((v) => `  ${v.key}: ${v.base} → ${v.current}`).join("\n") +
        "\nA file moved, renamed or split on this branch counts 0 at the base, " +
        "so its existing violations count as new: fix them in the same PR.",
    );
  }
  return (
    `eslint-count gate: OK (${files.length} changed file(s), ` +
    `${total(current)}, ${total(base)} at ${ref.slice(0, 10)})`
  );
}
