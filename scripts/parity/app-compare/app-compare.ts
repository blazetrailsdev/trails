/**
 * API and test parity for a ported Rails application (RFC-less tooling, the
 * application analogue of `parity:api` / `parity:test`).
 *
 * The gem-shaped gate stack resolves every port under `packages/<pkg>/lib`, so
 * an application ported under `examples/` is compared here instead: each
 * vendored `.rb` under `app/`, `lib/` and `test/` is mapped to its TS file by
 * `rubyFileToTs`, each Ruby method and `scope` to its TS spellings by
 * `rubyMethodToTs`, and each Ruby test name to an `it` / `test` title by
 * test-compare's `normalize`.
 *
 * Usage: pnpm parity:app [writebook] [--json] [--missing] [--min-api <pct>] [--min-tests <pct>]
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript-5";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "../conventions.js";
import { normalize } from "../../test-compare/compare.js";
import { extractTestsFromSource } from "../../test-compare/extract-ts-core.js";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export interface AppEntry {
  /** The `vendor/<source>/<ref>` tree the app is read from. */
  rubyRoot: string;
  /** The directory the port lives in. */
  tsRoot: string;
}

export const APPS: Record<string, AppEntry> = {
  writebook: {
    rubyRoot: "vendor/writebook/v1.2.9",
    tsRoot: "examples/electron-writebook",
  },
};

interface RubyMethod {
  owner: string;
  name: string;
  singleton: boolean;
  scope?: boolean;
  line: number;
}

interface RubyFile {
  methods: RubyMethod[];
  tests: { name: string; line: number }[];
}

export interface FileResult {
  rubyFile: string;
  tsFile: string | null;
  kind: "api" | "test";
  total: number;
  matched: number;
  missing: string[];
  /** TS test titles in the mapped file that no Ruby test names. */
  extra: string[];
}

/** `foo_test.rb` → the `foo.test.ts` / `foo.system.test.ts` it may port to. */
export function rubyTestFileToTs(rubyFile: string): string[] {
  const base = rubyFileToTs(rubyFile.replace(/_test\.rb$/, ".rb")).replace(/\.ts$/, "");
  return [`${base}.test.ts`, `${base}.system.test.ts`];
}

/**
 * Every member name a TS file declares: class members, object-literal methods
 * and function-valued properties at any depth, top-level functions, and the
 * names a `scope("name", …)` call registers.
 */
export function tsDeclaredNames(source: string, fileName: string): Set<string> {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, false);
  const names = new Set<string>();
  const nameOf = (n: ts.PropertyName | undefined): string | undefined => {
    if (!n) return undefined;
    if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n)) {
      return n.text.replace(/^#/, "");
    }
    return undefined;
  };
  const visit = (node: ts.Node): void => {
    if (ts.isConstructorDeclaration(node)) names.add("constructor");
    if (
      ts.isMethodDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node) ||
      ts.isPropertyDeclaration(node) ||
      ts.isPropertyAssignment(node) ||
      ts.isMethodSignature(node) ||
      ts.isPropertySignature(node)
    ) {
      const name = nameOf(node.name);
      if (name) names.add(name);
    }
    if ((ts.isFunctionDeclaration(node) || ts.isClassDeclaration(node)) && node.name) {
      names.add(node.name.text);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) names.add(node.name.text);
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "scope" &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      names.add(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return names;
}

function candidatesFor(m: RubyMethod): string[] {
  if (m.scope) return [snakeToCamel(m.name)];
  return rubyMethodToTs(m.name) ?? [];
}

function readIfExists(file: string): string | null {
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
}

export function compareApp(app: AppEntry, rubyFiles: Record<string, RubyFile>): FileResult[] {
  const results: FileResult[] = [];
  for (const [rubyFile, info] of Object.entries(rubyFiles)) {
    if (rubyFile.startsWith("test/")) {
      if (info.tests.length === 0) continue;
      const tsFile = rubyTestFileToTs(rubyFile).find((f) =>
        fs.existsSync(path.join(ROOT_DIR, app.tsRoot, f)),
      );
      const titles = new Set<string>();
      if (tsFile) {
        const source = fs.readFileSync(path.join(ROOT_DIR, app.tsRoot, tsFile), "utf8");
        for (const tc of extractTestsFromSource(source, tsFile).testCases) {
          if (!tc.pending) titles.add(normalize(tc.description));
        }
      }
      const missing = info.tests
        .filter((t) => !titles.has(normalize(t.name)))
        .map((t) => `${t.name} (${rubyFile}:${t.line})`);
      const rubyNames = new Set(info.tests.map((t) => normalize(t.name)));
      const extra = [...titles].filter((t) => !rubyNames.has(t));
      results.push({
        rubyFile,
        tsFile: tsFile ?? null,
        kind: "test",
        total: info.tests.length,
        matched: info.tests.length - missing.length,
        missing,
        extra,
      });
      continue;
    }
    const methods = info.methods.filter((m) => candidatesFor(m).length > 0);
    if (methods.length === 0) continue;
    const tsFile = rubyFileToTs(rubyFile);
    const source = readIfExists(path.join(ROOT_DIR, app.tsRoot, tsFile));
    const names = source ? tsDeclaredNames(source, tsFile) : new Set<string>();
    const missing = methods
      .filter((m) => !candidatesFor(m).some((c) => names.has(c)))
      .map((m) => `${m.owner}${m.singleton ? "." : "#"}${m.name} (${rubyFile}:${m.line})`);
    results.push({
      rubyFile,
      tsFile: source ? tsFile : null,
      kind: "api",
      total: methods.length,
      matched: methods.length - missing.length,
      missing,
      extra: [],
    });
  }
  return results;
}

function extractRuby(app: AppEntry): Record<string, RubyFile> {
  const out = execFileSync(
    "ruby",
    [
      path.join(ROOT_DIR, "scripts/parity/app-compare/extract-ruby-app.rb"),
      path.join(ROOT_DIR, app.rubyRoot),
    ],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return JSON.parse(out) as Record<string, RubyFile>;
}

function pct(matched: number, total: number): number {
  return total === 0 ? 100 : (matched / total) * 100;
}

function flagValue(args: string[], flag: string): number | undefined {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : Number(args[i + 1]);
}

export function main(args: string[] = process.argv.slice(2)): number {
  const name = args.find((a) => !a.startsWith("--") && !/^\d/.test(a)) ?? "writebook";
  const app = APPS[name];
  if (!app) throw new Error(`unknown app ${name}; known: ${Object.keys(APPS).join(", ")}`);
  if (!fs.existsSync(path.join(ROOT_DIR, app.rubyRoot))) {
    throw new Error(`${app.rubyRoot} is not vendored; run pnpm vendor:fetch`);
  }
  const results = compareApp(app, extractRuby(app));
  if (args.includes("--json")) {
    console.log(JSON.stringify(results, null, 2));
    return 0;
  }
  let status = 0;
  for (const kind of ["api", "test"] as const) {
    const rows = results.filter((r) => r.kind === kind);
    const total = rows.reduce((s, r) => s + r.total, 0);
    const matched = rows.reduce((s, r) => s + r.matched, 0);
    const files = rows.filter((r) => r.tsFile).length;
    const share = pct(matched, total);
    console.log(
      `${name} ${kind}: ${matched}/${total} (${share.toFixed(1)}%), ${files}/${rows.length} files ported`,
    );
    for (const r of rows.filter((r) => r.matched < r.total)) {
      console.log(`  ${r.rubyFile} → ${r.tsFile ?? "(no TS file)"}: ${r.matched}/${r.total}`);
      if (args.includes("--missing")) for (const m of r.missing) console.log(`      - ${m}`);
    }
    for (const r of rows.filter((r) => r.extra.length > 0)) {
      console.log(`  ${r.tsFile}: ${r.extra.length} test(s) with no Rails counterpart`);
      if (args.includes("--missing")) for (const e of r.extra) console.log(`      + ${e}`);
    }
    const min = flagValue(args, kind === "api" ? "--min-api" : "--min-tests");
    if (min !== undefined && share < min) {
      console.error(`${name} ${kind} parity ${share.toFixed(1)}% is below --min ${min}%`);
      status = 1;
    }
  }
  return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
