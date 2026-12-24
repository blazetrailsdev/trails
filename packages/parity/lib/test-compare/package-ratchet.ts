/**
 * The per-package parity ratchet (RFC 0248, `trailties-parity-ratchet-gate`):
 * the gate that holds a package's parity from regressing until its 100% gate
 * can land, and is that 100% gate once it does. For each package with a
 * `parity/parity-ratchet.json` it fails when
 *
 *   - a test sits under a describe path the Ruby class does not use (Desc) or
 *     in another file than its Ruby counterpart's (Move);
 *   - a skipped or todo test (`it.skip`, `test.skip`, `describe.skip`, their
 *     `.each` forms, `it.todo`, `xit`, `xtest`, `xdescribe`) carries neither a
 *     `PERMANENT-SKIP:` line nor a `BLOCKED: <story-id>` line naming an open
 *     story, read by the extractor's own {@link skipReceipt};
 *   - test Miss or API Miss is above the committed baseline.
 *
 * A count below the baseline passes and prints the figure to lower the
 * baseline to: two PRs that each port a test would otherwise both write the
 * same lowered number and leave `main` red.
 *
 * `{ "complete": true }` in place of the counts is the 100% gate. Miss, Desc and
 * Move are 0, every Ruby file has its TS file, no file is misplaced,
 * inheritance and arity match, a `BLOCKED:` skip is refused like an unreceipted
 * one, and the package's unported files and scoped skips
 * ({@link unreceiptedExclusions}) are each `PERMANENT:`.
 *
 * Reads `convention-comparison.json` (`pnpm parity:test`),
 * `api-comparison.json` (`pnpm parity:api`) and the story markdown of the
 * tasks checkout at `<root>/tasks`, which a complete package does not need.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */

import { existsSync } from "fs";
import * as fs from "fs/promises";
import * as path from "path";
import * as ts from "typescript-5";
import { ROOT_PACKAGE_NAME } from "../api-compare/config.js";
import type { ParityConfig } from "../config.js";
import { outputDir, ROOT_DIR } from "../output-dir.js";
import { parityConfig } from "../root.js";
import { skipReceipt } from "./extract-ts-core.js";

export const description =
  "per-package parity ratchet, or 100% gate: Desc/Move, skip receipts, Miss";

export const BASELINE_PATH = "parity/parity-ratchet.json";

const CLOSED_STATUSES = new Set(["done", "closed"]);

const TEST_ROOTS = new Set(["it", "test", "describe"]);

export interface Baseline {
  testMissing: number;
  apiMissing: number;
}

/** A committed `parity-ratchet.json`: the counts to hold, or the 100% gate. */
export type Ratchet = Baseline | { complete: true };

interface TestFileRow {
  rubyFile: string;
  tsFileExists: boolean;
  missing: number;
  wrongDescribe: number;
  misplaced: number;
}

interface ApiResult {
  package: string;
  missing: number;
  misplacedFiles: number;
  inheritance: { checked: number; matched: number };
  arity: { mismatched: number };
  files: { rubyFile: string; tsFileExists: boolean }[];
}

export interface UnreceiptedSkip {
  line: number;
  blocked?: string;
}

/** The identifiers of a callee chain (`it.skip.each` → `it`, `skip`, `each`), or null. */
function calleeChain(expression: ts.Expression): string[] | null {
  if (ts.isIdentifier(expression)) return [expression.text];
  if (ts.isPropertyAccessExpression(expression)) {
    const head = calleeChain(expression.expression);
    return head === null ? null : [...head, expression.name.text];
  }
  return null;
}

function isPendingCall(node: ts.CallExpression): boolean {
  const chain = calleeChain(node.expression);
  if (chain === null) return false;
  const [root, ...rest] = chain;
  const pending =
    ["xit", "xtest", "xdescribe"].includes(root) ||
    (TEST_ROOTS.has(root) && (rest.includes("skip") || rest.includes("todo")));
  if (!pending) return false;
  if (rest.includes("each")) return true;
  const title = node.arguments[0];
  return title !== undefined && (ts.isStringLiteral(title) || ts.isTemplateLiteral(title));
}

/**
 * Every pending test or suite in `text` without a receipt: no receipt at all,
 * or a `BLOCKED:` naming no story or one `isOpen` rejects.
 */
export function unreceiptedSkips(
  text: string,
  isOpen: (id: string) => boolean,
  fileName = "x.test.ts",
): UnreceiptedSkip[] {
  const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const found: UnreceiptedSkip[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && isPendingCall(node)) {
      const receipt = skipReceipt(sourceFile, node);
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
      if (receipt === null) found.push({ line });
      else if ("blocked" in receipt && !isOpen(receipt.blocked)) {
        found.push({ line, blocked: receipt.blocked });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

async function testFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.endsWith(".test.ts"))
    .map((e) => path.join(e.parentPath, e.name))
    .filter((f) => !f.split(path.sep).includes("fixtures"))
    .sort();
}

/** Each story's frontmatter `status:`, keyed by id, from `<tasksDir>/rfcs/*\/stories/*.md`. */
export async function storyStatuses(tasksDir: string): Promise<Map<string, string>> {
  const statuses = new Map<string, string>();
  const rfcsDir = path.join(tasksDir, "rfcs");
  for (const rfc of await fs.readdir(rfcsDir)) {
    const dir = path.join(rfcsDir, rfc, "stories");
    const entries = await fs.readdir(dir).catch(() => [] as string[]);
    for (const entry of entries.filter((e) => e.endsWith(".md"))) {
      const text = await fs.readFile(path.join(dir, entry), "utf-8");
      const status = /^status:\s*"?([a-z-]+)"?\s*$/m.exec(text)?.[1];
      if (status !== undefined) statuses.set(entry.slice(0, -3), status);
    }
  }
  if (statuses.size === 0) throw new Error(`no stories under ${rfcsDir}`);
  return statuses;
}

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf-8")) as T;
}

/**
 * The rows that take a `pkg` file or method out of the comparison with no
 * `PERMANENT:` receipt: its unported files, and the scoped skips that name `pkg`
 * or, naming no package, one of its `rubyFiles`.
 */
export function unreceiptedExclusions(
  pkg: string,
  rubyFiles: ReadonlySet<string>,
  config: Pick<ParityConfig, "unportedFiles" | "conventions"> = parityConfig,
): string[] {
  const unported = (config.unportedFiles ?? [])
    .filter((u) => u.package === pkg)
    .map((u) => ({ row: `unported file ${u.pattern ?? u.testFile}`, reason: u.reason }));
  const skips = config.conventions.scopedSkipGroups
    .filter((g) => g.packages?.includes(pkg) ?? g.rubyFiles.some((f) => rubyFiles.has(f)))
    .map((g) => ({ row: `scoped skip ${g.names.join(", ")}`, reason: g.reason }));
  return [...unported, ...skips]
    .filter(({ reason }) => !reason.includes("PERMANENT:"))
    .map(({ row }) => `${pkg}: ${row} has no \`PERMANENT:\` receipt in its reason.`);
}

function incompleteApi(pkg: string, api: ApiResult): string[] {
  const failures = api.files
    .filter((f) => !f.tsFileExists)
    .map((f) => `${pkg}: ${f.rubyFile} has no TS file.`);
  if (api.misplacedFiles > 0) failures.push(`${pkg}: ${api.misplacedFiles} file(s) misplaced.`);
  const { checked, matched } = api.inheritance;
  if (matched < checked) failures.push(`${pkg}: inheritance matches ${matched} of ${checked}.`);
  if (api.arity.mismatched > 0) {
    failures.push(`${pkg}: ${api.arity.mismatched} method(s) with the wrong arity.`);
  }
  return failures;
}

export async function check(pkg: string, root = ROOT_DIR): Promise<string[]> {
  const failures: string[] = [];
  const pkgDir = pkg === ROOT_PACKAGE_NAME ? root : path.join(root, "packages", pkg);
  const ratchet = await readJson<Ratchet>(path.join(pkgDir, BASELINE_PATH));
  const complete = "complete" in ratchet;
  const baseline = complete ? { testMissing: 0, apiMissing: 0 } : ratchet;

  const tests = await readJson<{
    results: { package: string; files: TestFileRow[] }[];
  }>(path.join(outputDir("test-compare", root), "convention-comparison.json"));
  const testResult = tests.results.find((r) => r.package === pkg);
  if (testResult === undefined) return [`${pkg}: not in convention-comparison.json`];
  const sum = (key: "missing" | "wrongDescribe" | "misplaced") =>
    testResult.files.reduce((n, f) => n + f[key], 0);

  const desc = sum("wrongDescribe");
  const move = sum("misplaced");
  if (desc > 0 || move > 0) {
    failures.push(
      `${pkg}: ${desc} test(s) under the wrong describe and ${move} in the wrong file; ` +
        `\`pnpm parity:test --package ${pkg} --missing\` names each.`,
    );
  }

  const tasksDir = path.join(root, "tasks");
  const statuses =
    complete || (pkg === ROOT_PACKAGE_NAME && !existsSync(tasksDir))
      ? new Map<string, string>()
      : await storyStatuses(tasksDir);
  const isOpen = (id: string) => statuses.has(id) && !CLOSED_STATUSES.has(statuses.get(id)!);
  for (const file of await testFiles(path.join(pkgDir, "test"))) {
    const rel = path.relative(root, file);
    for (const skip of unreceiptedSkips(await fs.readFile(file, "utf-8"), isOpen, file)) {
      if (complete) {
        failures.push(`${rel}:${skip.line}: skip with no \`PERMANENT-SKIP:\` line above it`);
        continue;
      }
      failures.push(
        skip.blocked === undefined
          ? `${rel}:${skip.line}: skip with no \`PERMANENT-SKIP:\` or \`BLOCKED: <story-id>\` line above it`
          : `${rel}:${skip.line}: \`BLOCKED: ${skip.blocked}\` names no open story` +
              (statuses.has(skip.blocked) ? ` (it is ${statuses.get(skip.blocked)})` : ""),
      );
    }
  }

  const api = await readJson<{ results: ApiResult[] }>(
    path.join(outputDir("api-compare", root), "api-comparison.json"),
  );
  const apiResult = api.results.find((r) => r.package === pkg);
  if (apiResult === undefined) return [...failures, `${pkg}: not in api-comparison.json`];

  if (complete) {
    for (const f of testResult.files.filter((f) => !f.tsFileExists)) {
      failures.push(`${pkg}: ${f.rubyFile} has no TS test file.`);
    }
    failures.push(...incompleteApi(pkg, apiResult));
    failures.push(...unreceiptedExclusions(pkg, new Set(apiResult.files.map((f) => f.rubyFile))));
  }

  const measured: Baseline = { testMissing: sum("missing"), apiMissing: apiResult.missing };
  for (const key of ["testMissing", "apiMissing"] as const) {
    if (measured[key] > baseline[key]) {
      failures.push(`${pkg}: ${key} rose to ${measured[key]} (baseline ${baseline[key]}).`);
    } else if (measured[key] < baseline[key]) {
      console.log(
        `package-ratchet: ${pkg} ${key} fell to ${measured[key]}: lower \`${key}\` in ` +
          `${path.relative(root, path.join(pkgDir, BASELINE_PATH))} from ${baseline[key]} to ${measured[key]}.`,
      );
    }
  }
  return failures;
}

export async function main(argv: string[] = [], root = ROOT_DIR): Promise<number> {
  const at = argv.indexOf("--package");
  const pkg = at === -1 ? undefined : argv[at + 1];
  if (pkg === undefined) {
    console.error("package-ratchet: --package <name> is required");
    return 1;
  }
  const failures = await check(pkg, root);
  if (failures.length > 0) {
    console.error(`\npackage-ratchet: ${failures.length} failure(s)\n`);
    for (const line of failures) console.error(`  - ${line}`);
    return 1;
  }
  console.log(`package-ratchet: ${pkg} holds its ratchet.`);
  return 0;
}
