/**
 * The per-package parity ratchet (RFC 0248, `trailties-parity-ratchet-gate`):
 * the gate that holds a package's parity from regressing until its 100% gate
 * can land, and is that 100% gate once it does. For each package with a
 * `parity/parity-ratchet.json` it fails when
 *
 *   - a test sits under a describe path the Ruby class does not use (Desc) or
 *     in another file than its Ruby counterpart's (Move);
 *   - a skipped or todo test (`it.skip`, `test.skip`, `describe.skip`, their
 *     `.each` forms, `it.todo`, `it.fails`, `xit`, `xtest`, `xdescribe`,
 *     `ctx.skip()`, `it.skipIf(true)`, `it.runIf(false)`) carries neither a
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
 * one, each `PERMANENT-SKIP:` cites a section ({@link uncitedSkips}), and each
 * row that takes part of the package out of the comparison
 * ({@link unreceiptedExclusions}) is `PERMANENT:`.
 *
 * Reads `convention-comparison.json` (`pnpm parity:test`),
 * `api-comparison.json` (`pnpm parity:api`), the Ruby manifests beside them and the story markdown of the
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
import { compileConventions, rubyMethodToTs } from "../conventions.js";
import { outputDir, ROOT_DIR } from "../output-dir.js";
import { parityConfig } from "../root.js";
import { skipReceipt } from "@blazetrails/app-parity/test-compare/extract-ts-core";
import type { UnportedFile } from "../unported-files/types.js";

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

const LITERAL_GATES: Record<string, ts.SyntaxKind> = {
  skipIf: ts.SyntaxKind.TrueKeyword,
  runIf: ts.SyntaxKind.FalseKeyword,
};

function isPendingCall(node: ts.CallExpression): boolean {
  const chain = calleeChain(node.expression);
  if (chain === null) return false;
  const [root, ...rest] = chain;
  const last = rest.at(-1);
  if (TEST_ROOTS.has(root) && last !== undefined && Object.hasOwn(LITERAL_GATES, last)) {
    return node.arguments[0]?.kind === LITERAL_GATES[last];
  }
  const pending =
    ["xit", "xtest", "xdescribe"].includes(root) ||
    (TEST_ROOTS.has(root) && ["skip", "todo", "fails"].some((m) => rest.includes(m)));
  if (!pending) return false;
  if (rest.includes("each")) return true;
  const title = node.arguments[0];
  return title !== undefined && (ts.isStringLiteral(title) || ts.isTemplateLiteral(title));
}

const CONTEXT_ROOTS = new Set(["it", "test", "beforeEach", "afterEach"]);

/** `node`'s callee chain, through each modifier's own call: `it`, `skipIf`, `for` in `it.skipIf(x).for(rows)("a", fn)`. */
function testChain(node: ts.Expression): string[] {
  if (ts.isCallExpression(node)) return testChain(node.expression);
  if (ts.isPropertyAccessExpression(node)) return [...testChain(node.expression), node.name.text];
  return ts.isIdentifier(node) ? [node.text] : [];
}

/**
 * The calls in a test's or hook's callbacks that skip the test through its context, `ctx.skip()`
 * or a destructured `skip()`. One on a runtime condition, `ctx.skip(!pg)`, is a
 * lane gate and is left out, and `.each` passes its callback row data and no context.
 */
function contextSkips(node: ts.CallExpression): ts.CallExpression[] {
  const [root, ...modifiers] = testChain(node);
  if (!CONTEXT_ROOTS.has(root) || modifiers.includes("each")) return [];
  const at = modifiers.includes("for") ? 1 : 0;
  const found: ts.CallExpression[] = [];
  for (const fn of node.arguments) {
    if (!ts.isArrowFunction(fn) && !ts.isFunctionExpression(fn)) continue;
    const context = fn.parameters[at]?.name;
    if (context === undefined || ts.isArrayBindingPattern(context)) continue;
    const skip = ts.isIdentifier(context)
      ? `${context.text}.skip`
      : context.elements
          .find((e) => (e.propertyName ?? e.name).getText() === "skip")
          ?.name.getText();
    const visit = (inner: ts.Node): void => {
      if (ts.isCallExpression(inner) && calleeChain(inner.expression)?.join(".") === skip) {
        const [condition] = inner.arguments;
        if (
          condition === undefined ||
          ts.isStringLiteralLike(condition) ||
          condition.kind === ts.SyntaxKind.TrueKeyword
        ) {
          found.push(inner);
        }
      }
      ts.forEachChild(inner, visit);
    };
    if (skip !== undefined) visit(fn.body);
  }
  return found;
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
  const skipping = new Set<ts.Node>();
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) for (const skip of contextSkips(node)) skipping.add(skip);
    if (ts.isCallExpression(node) && (skipping.has(node) || isPendingCall(node))) {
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

/** What a package's Ruby defines, before any skip or unported row drops part of it. */
export interface RubySide {
  /** `<file>#<method>` for each method. */
  methods: ReadonlySet<string>;
  files: ReadonlySet<string>;
  classes: ReadonlySet<string>;
  /** Each test file's test names. */
  tests: ReadonlyMap<string, ReadonlySet<string>>;
}

interface RubyEntityRow {
  file: string;
  instanceMethods: { name: string; file?: string }[];
  classMethods: { name: string; file?: string }[];
}

async function rubySide(pkg: string, root: string): Promise<RubySide> {
  const api = await readJson<{
    packages: Record<string, Record<"classes" | "modules", Record<string, RubyEntityRow>>>;
  }>(path.join(outputDir("api-compare", root), "rails-api.json"));
  const suite = await readJson<{
    packages: Record<string, { files: { file: string; testCases: { description: string }[] }[] }>;
  }>(path.join(outputDir("test-compare", root), "rails-tests.json"));
  const { classes, modules } = api.packages[pkg];
  const entities = [...Object.values(classes), ...Object.values(modules)];
  const defs = entities.flatMap((e) =>
    [...e.instanceMethods, ...e.classMethods].map((m) => ({
      name: m.name,
      file: m.file ?? e.file,
    })),
  );
  const tests = new Map<string, Set<string>>();
  for (const { file, testCases } of suite.packages[pkg].files) {
    const names = tests.get(file) ?? new Set();
    tests.set(file, names);
    for (const t of testCases) names.add(t.description);
  }
  return {
    methods: new Set(defs.map((d) => `${d.file}#${d.name}`)),
    files: new Set([...entities, ...defs].map((d) => d.file)),
    classes: new Set([...Object.keys(classes), ...Object.keys(modules)]),
    tests,
  };
}

/**
 * The rows that take part of `pkg` out of the comparison with no `PERMANENT:`
 * receipt: unported files and tests, global and scoped skips, arity overrides, and the
 * classes the inheritance check or the whole comparison skips. A global skip is
 * `pkg`'s for each name it defines and does not score. A row that names
 * no package is `pkg`'s when it matches what `ruby` defines.
 */
export function unreceiptedExclusions(
  pkg: string,
  ruby: RubySide,
  config: Pick<
    ParityConfig,
    "unportedFiles" | "conventions" | "packages" | "exempt"
  > = parityConfig,
): string[] {
  const conventions = compileConventions(config);
  const defined = new Set([...ruby.methods].map((m) => m.slice(m.indexOf("#") + 1)));
  const {
    skipGroups,
    scopedSkipGroups,
    arityOverrideGroups,
    inheritanceSkipClasses,
    rubyOnlyClasses,
  } = config.conventions;
  const names = (pattern: string | undefined, file: string) =>
    pattern !== undefined && `/${file}`.includes(pattern);
  const drops = (u: UnportedFile) =>
    [...ruby.files].some((f) => names(u.pattern, f)) ||
    [...ruby.tests].some(
      ([f, cases]) => names(u.testFile, f) && (u.tests?.some((t) => cases.has(t)) ?? true),
    );
  const defines = (g: { names: string[]; rubyFiles: string[] }) =>
    g.rubyFiles.some((f) => g.names.some((n) => ruby.methods.has(`${f}#${n}`)));
  const rows = [
    ...(config.unportedFiles ?? [])
      .filter((u) => ("package" in u && u.package ? u.package === pkg : drops(u)))
      .map((u) => ({ row: `unported file ${u.pattern ?? u.testFile}`, reason: u.reason })),
    ...skipGroups
      .map(({ names, reason }) => ({
        names: names.filter(
          (n) => defined.has(n) && rubyMethodToTs(n, undefined, pkg, conventions) === null,
        ),
        reason,
      }))
      .filter((g) => g.names.length > 0)
      .map((g) => ({ row: `global skip ${g.names.join(", ")}`, reason: g.reason })),
    ...scopedSkipGroups
      .filter((g) => g.packages?.includes(pkg) ?? defines(g))
      .map((g) => ({ row: `scoped skip ${g.names.join(", ")}`, reason: g.reason })),
    ...arityOverrideGroups
      .filter(defines)
      .map((g) => ({ row: `arity override ${g.names.join(", ")}`, reason: g.reason })),
    ...[...inheritanceSkipClasses, ...rubyOnlyClasses]
      .filter((c) => ruby.classes.has(c.fqn))
      .map((c) => ({ row: `skipped class ${c.fqn}`, reason: c.reason })),
  ];
  return rows
    .filter(({ reason }) => !reason.includes("PERMANENT:"))
    .map(({ row }) => `${pkg}: ${row} has no \`PERMANENT:\` receipt in its reason.`);
}

/** The lines of `text` whose `PERMANENT-SKIP:` comment cites no document section by name. */
export function uncitedSkips(text: string): number[] {
  const lines = text.split("\n");
  const opener = /^\s*(?:\/\/|\/\*+|\*)\s*/;
  return lines.flatMap((line, i) => {
    if (!opener.test(line) || !line.includes("PERMANENT-SKIP:")) return [];
    let end = i + 1;
    while (opener.test(lines[end] ?? "")) end++;
    const comment = lines.slice(i, end).map((l) => l.replace(opener, ""));
    return /\.md\b[^"]*"[^"]+"/.test(comment.join(" ")) ? [] : [i + 1];
  });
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
    const text = await fs.readFile(file, "utf-8");
    if (complete) {
      for (const line of uncitedSkips(text)) {
        failures.push(`${rel}:${line}: \`PERMANENT-SKIP:\` cites no section by name`);
      }
    }
    for (const skip of unreceiptedSkips(text, isOpen, file)) {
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
    failures.push(...unreceiptedExclusions(pkg, await rubySide(pkg, root)));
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
