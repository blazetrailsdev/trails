/**
 * The per-package parity ratchet (RFC 0248, `trailties-parity-ratchet-gate`):
 * the gate that holds a package's parity from regressing until its 100% gate
 * can land. For each package with a `parity/parity-ratchet.json` it fails when
 *
 *   - a test sits under a describe path the Ruby class does not use (Desc) or
 *     in another file than its Ruby counterpart's (Move);
 *   - an `it.skip` / `test.skip` / `describe.skip` carries no `PERMANENT-SKIP:`
 *     or `BLOCKED: <story-id>` line, in the comment block directly above it or
 *     above the run of one-line skips it belongs to;
 *   - test Miss or API Miss is above the committed baseline.
 *
 * A count below the baseline fails too, naming the new figure, so the PR that
 * lowers it also lowers the baseline: the baseline only goes down.
 *
 * Reads `convention-comparison.json` (`pnpm parity:test`) and
 * `api-comparison.json` (`pnpm parity:api`); `--no-regen` is implied.
 *
 * Hard rules: no node:* imports, no process.*, async fs only.
 */

import * as fs from "fs/promises";
import * as path from "path";
import { outputDir, ROOT_DIR } from "../output-dir.js";

export const description = "per-package parity ratchet: Desc/Move, skip receipts, Miss baselines";

export const BASELINE_PATH = "parity/parity-ratchet.json";

export interface Baseline {
  testMissing: number;
  apiMissing: number;
}

interface TestFileRow {
  missing: number;
  wrongDescribe: number;
  misplaced: number;
}

const SKIP_CALL = /\b(?:it|test|describe)\.skip\(\s*["'`]/;
const ONE_LINE_SKIP = /\b(?:it|test|describe)\.skip\(.*\);\s*$/;
const RECEIPT = /PERMANENT-SKIP:|BLOCKED:\s*[a-z0-9][a-z0-9-]*/;
const COMMENT = /^\s*(?:\/\/|\/\*|\*)/;

/** Every skip in `text` with no receipt above it, as 1-based line numbers. */
export function unreceiptedSkips(text: string): number[] {
  const lines = text.split("\n");
  const found: number[] = [];
  lines.forEach((line, i) => {
    if (!SKIP_CALL.test(line) || COMMENT.test(line)) return;
    for (let j = i - 1; j >= 0; j--) {
      const above = lines[j];
      if (COMMENT.test(above)) {
        if (RECEIPT.test(above)) return;
      } else if (!ONE_LINE_SKIP.test(above)) {
        break;
      }
    }
    found.push(i + 1);
  });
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

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf-8")) as T;
}

export async function check(pkg: string, root = ROOT_DIR): Promise<string[]> {
  const failures: string[] = [];
  const pkgDir = path.join(root, "packages", pkg);
  const baseline = await readJson<Baseline>(path.join(pkgDir, BASELINE_PATH));

  const tests = await readJson<{
    results: { package: string; files: TestFileRow[] }[];
  }>(path.join(outputDir("test-compare", root), "convention-comparison.json"));
  const testResult = tests.results.find((r) => r.package === pkg);
  if (testResult === undefined) return [`${pkg}: not in convention-comparison.json`];
  const sum = (key: keyof TestFileRow) => testResult.files.reduce((n, f) => n + f[key], 0);

  const desc = sum("wrongDescribe");
  const move = sum("misplaced");
  if (desc > 0 || move > 0) {
    failures.push(
      `${pkg}: ${desc} test(s) under the wrong describe and ${move} in the wrong file; ` +
        `\`pnpm parity:test --package ${pkg} --missing\` names each.`,
    );
  }

  for (const file of await testFiles(path.join(pkgDir, "test"))) {
    for (const line of unreceiptedSkips(await fs.readFile(file, "utf-8"))) {
      failures.push(
        `${path.relative(root, file)}:${line}: skip with no \`PERMANENT-SKIP:\` or \`BLOCKED: <story-id>\` line above it`,
      );
    }
  }

  const api = await readJson<{ results: { package: string; missing: number }[] }>(
    path.join(outputDir("api-compare", root), "api-comparison.json"),
  );
  const apiResult = api.results.find((r) => r.package === pkg);
  if (apiResult === undefined) return [...failures, `${pkg}: not in api-comparison.json`];

  const measured: Baseline = { testMissing: sum("missing"), apiMissing: apiResult.missing };
  for (const key of ["testMissing", "apiMissing"] as const) {
    if (measured[key] > baseline[key]) {
      failures.push(`${pkg}: ${key} rose to ${measured[key]} (baseline ${baseline[key]}).`);
    } else if (measured[key] < baseline[key]) {
      failures.push(
        `${pkg}: ${key} fell to ${measured[key]}: lower \`${key}\` in ` +
          `packages/${pkg}/${BASELINE_PATH} from ${baseline[key]} to ${measured[key]}.`,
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
  console.log(`package-ratchet: ${pkg} holds its baseline.`);
  return 0;
}
