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
 * The API denominator is the `def`s and `scope :name` calls a file writes.
 * Methods a macro generates (`attr_*`, `delegate`, associations, `enum`) are
 * not counted on either side.
 *
 * Usage: pnpm parity:app [writebook] [--json] [--missing] [--min-api <pct>] [--min-tests <pct>]
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript-5";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "../conventions.js";
import { normalize } from "../test-compare/compare.js";
import { extractTestsFromSource } from "../test-compare/extract-ts-core.js";

export const description = "API and test parity for a ported Rails application";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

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

interface RubyTest {
  name: string;
  line: number;
  interpolated?: boolean;
}

/** A line that opens a Vitest test as a statement, so a `.map((it) => it.get("src"))` is not read as one. */
const TEST_CALL = /^\s*(it|test)(\.\w+)*(\([^)]*\))?\(/;

/**
 * A Ruby test name written with `#{…}` (one test per loop iteration) as a
 * pattern each TS title it expands to matches.
 */
export function interpolationPattern(name: string): RegExp {
  const parts = normalize(name).split(/#\{[^}]*\}/);
  return new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`);
}

export interface RubyMethod {
  owner: string;
  name: string;
  singleton: boolean;
  scope?: boolean;
  line: number;
}

interface RubyFile {
  methods: RubyMethod[];
  /** `interpolated` names keep their `#{…}` source, so they count as missing until ported. */
  tests: RubyTest[];
}

export interface FileResult {
  rubyFile: string;
  tsFile: string | null;
  kind: "api" | "test";
  total: number;
  matched: number;
  missing: string[];
  /** Ruby tests whose TS port is pending (`it.skip` / `it.todo`); also in `missing`. */
  skipped: string[];
  /** TS test titles in the mapped file that no Ruby test names. */
  extra: string[];
}

/** `foo_test.rb` → the `foo.test.ts` / `foo.system.test.ts` it may port to. */
export function rubyTestFileToTs(rubyFile: string): string[] {
  const base = rubyFileToTs(rubyFile.replace(/_test\.rb$/, ".rb")).replace(/\.ts$/, "");
  return [`${base}.test.ts`, `${base}.system.test.ts`];
}

/** One member a TS file declares, with the class or module object it sits on. */
export interface TsMember {
  /** The class or module-object name; `null` for a top-level function or a `scope` call. */
  owner: string | null;
  /** Which side of Ruby's method table it answers; `any` for a top-level function. */
  side: "static" | "instance" | "any";
  name: string;
}

/**
 * The members a TS file declares: class members (static or instance), the
 * methods of an object literal bound to a top-level `const` (directly or
 * as any object argument of `defineModule(…)`; a `ClassMethods` object answers the static
 * side), top-level functions, and the names a `scope("name", …)` call
 * registers. Function locals and option keys are never members.
 */
export function tsDeclaredMembers(source: string, fileName: string): TsMember[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ESNext, false);
  const members: TsMember[] = [];
  const nameOf = (n: ts.PropertyName | undefined): string | undefined => {
    if (!n) return undefined;
    if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isPrivateIdentifier(n)) {
      return n.text.replace(/^#/, "");
    }
    return undefined;
  };
  const isFunctionLike = (e: ts.Expression): boolean =>
    ts.isFunctionExpression(e) || ts.isArrowFunction(e);
  const moduleObjects = (e: ts.Expression | undefined): ts.ObjectLiteralExpression[] => {
    if (!e) return [];
    if (ts.isObjectLiteralExpression(e)) return [e];
    if (ts.isCallExpression(e)) return e.arguments.filter(ts.isObjectLiteralExpression);
    return [];
  };
  const addClassLike = (owner: string, list: ts.NodeArray<ts.ClassElement | ts.TypeElement>) => {
    for (const m of list) {
      if (ts.isConstructorDeclaration(m)) {
        members.push({ owner, side: "instance", name: "constructor" });
        continue;
      }
      const name = nameOf(m.name);
      if (!name) continue;
      const isStatic =
        ts.canHaveModifiers(m) &&
        (ts.getModifiers(m) ?? []).some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword);
      members.push({ owner, side: isStatic ? "static" : "instance", name });
    }
  };
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      members.push({ owner: null, side: "any", name: stmt.name.text });
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      addClassLike(stmt.name.text, stmt.members);
    } else if (ts.isInterfaceDeclaration(stmt)) {
      addClassLike(stmt.name.text, stmt.members);
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const owner = decl.name.text;
        if (decl.initializer && isFunctionLike(decl.initializer)) {
          members.push({ owner: null, side: "any", name: owner });
          continue;
        }
        const side = owner === "ClassMethods" ? "static" : "instance";
        for (const prop of moduleObjects(decl.initializer).flatMap((o) => o.properties)) {
          const name = nameOf(prop.name);
          if (!name) continue;
          if (
            ts.isMethodDeclaration(prop) ||
            ts.isGetAccessorDeclaration(prop) ||
            ts.isSetAccessorDeclaration(prop) ||
            (ts.isPropertyAssignment(prop) && isFunctionLike(prop.initializer))
          ) {
            members.push({ owner: side === "static" ? null : owner, side, name });
          }
        }
      }
    }
  }
  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "scope" &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      members.push({ owner: null, side: "static", name: node.arguments[0].text });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return members;
}

/**
 * Whether `m` is ported by one of `members`: a candidate spelling on the same
 * side of the method table, on the TS class or module object named after the
 * Ruby owner's last segment, or on the file's only owner where it declares
 * no such name.
 */
export function isPorted(m: RubyMethod, members: readonly TsMember[]): boolean {
  const candidates = candidatesFor(m);
  const side = m.singleton ? "static" : "instance";
  const owner = m.owner.split("::").at(-1) ?? "";
  const owners = new Set(members.flatMap((t) => (t.owner === null ? [] : [t.owner])));
  return members.some(
    (t) =>
      candidates.includes(t.name) &&
      (t.side === "any" || t.side === side) &&
      (t.owner === null || t.owner === owner || (!owners.has(owner) && owners.size === 1)),
  );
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
      const pending = new Set<string>();
      if (tsFile) {
        const source = fs.readFileSync(path.join(ROOT_DIR, app.tsRoot, tsFile), "utf8");
        const lines = source.split("\n");
        for (const tc of extractTestsFromSource(source, tsFile).testCases) {
          if (!TEST_CALL.test(lines[tc.line - 1] ?? "")) continue;
          (tc.pending ? pending : titles).add(normalize(tc.description));
        }
      }
      const isIn = (t: RubyTest, set: Set<string>): boolean =>
        t.interpolated
          ? [...set].some((title) => interpolationPattern(t.name).test(title))
          : set.has(normalize(t.name));
      const isMatched = (t: RubyTest): boolean => isIn(t, titles);
      const missing = info.tests
        .filter((t) => !isMatched(t))
        .map((t) => `${t.name} (${rubyFile}:${t.line})${t.interpolated ? " [interpolated]" : ""}`);
      const skipped = info.tests
        .filter((t) => !isMatched(t) && isIn(t, pending))
        .map((t) => `${t.name} (${rubyFile}:${t.line})`);
      const rubyNames = new Set(info.tests.map((t) => normalize(t.name)));
      const patterns = info.tests
        .filter((t) => t.interpolated)
        .map((t) => interpolationPattern(t.name));
      const extra = [...titles].filter(
        (t) => !rubyNames.has(t) && !patterns.some((re) => re.test(t)),
      );
      results.push({
        rubyFile,
        tsFile: tsFile ?? null,
        kind: "test",
        total: info.tests.length,
        matched: info.tests.length - missing.length,
        missing,
        skipped,
        extra,
      });
      continue;
    }
    const methods = info.methods.filter((m) => candidatesFor(m).length > 0);
    if (methods.length === 0) continue;
    const tsFile = rubyFileToTs(rubyFile);
    const source = readIfExists(path.join(ROOT_DIR, app.tsRoot, tsFile));
    const members = source ? tsDeclaredMembers(source, tsFile) : [];
    const missing = methods
      .filter((m) => !isPorted(m, members))
      .map((m) => `${m.owner}${m.singleton ? "." : "#"}${m.name} (${rubyFile}:${m.line})`);
    results.push({
      rubyFile,
      tsFile: source ? tsFile : null,
      kind: "api",
      total: methods.length,
      matched: methods.length - missing.length,
      missing,
      skipped: [],
      extra: [],
    });
  }
  return results;
}

function extractRuby(app: AppEntry): Record<string, RubyFile> {
  const out = execFileSync(
    "ruby",
    [
      path.join(ROOT_DIR, "packages/parity/lib/app-compare/extract-ruby-app.rb"),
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
  if (i === -1) return undefined;
  const value = Number(args[i + 1]);
  if (args[i + 1] === undefined || Number.isNaN(value)) {
    throw new Error(`${flag} needs a numeric percentage`);
  }
  return value;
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
    const skipped = rows.reduce((s, r) => s + r.skipped.length, 0);
    const share = pct(matched, total);
    console.log(
      `${name} ${kind}: ${matched}/${total} (${share.toFixed(1)}%), ${files}/${rows.length} files ported${kind === "test" ? `, ${skipped} of the rest skipped` : ""}`,
    );
    for (const r of rows.filter((r) => r.matched < r.total)) {
      console.log(`  ${r.rubyFile} → ${r.tsFile ?? "(no TS file)"}: ${r.matched}/${r.total}`);
      if (args.includes("--missing")) {
        for (const m of r.missing) {
          const isSkipped = r.skipped.some((k) => m.startsWith(k));
          console.log(`      - ${m}${isSkipped ? " [skipped]" : ""}`);
        }
      }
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
