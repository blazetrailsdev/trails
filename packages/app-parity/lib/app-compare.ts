import * as ts from "typescript-5";
import { SURFACES, type Surface } from "./config.js";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "./conventions.js";
import { compareGems, reportGems } from "./deps.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { File, Open3 } from "./sibling.js";
import { extractTestsFromSource } from "./test-compare/extract-ts-core.js";
import { normalize } from "./test-compare/normalize.js";

interface RubyTest {
  name: string;
  line: number;
  interpolated?: boolean;
}

const OPTIONS = ["--json", "--missing", "--min-api", "--min-tests"];

const TEST_CALL = /^\s*(it|test)(\.\w+)*(\([^)]*\))?\(/;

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

export interface RubyMacro {
  macro: string;
  name: string;
  options: Record<string, unknown>;
  line: number;
}

export interface RubyFile {
  methods: RubyMethod[];
  tests: RubyTest[];
  models?: Record<string, RubyMacro[]>;
}

export interface FileResult {
  rubyFile: string;
  tsFile: string | null;
  kind: "api" | "test";
  total: number;
  matched: number;
  missing: string[];
  skipped: string[];
  extra: string[];
}

export function rubyTestFileToTs(rubyFile: string): string[] {
  const base = rubyFileToTs(rubyFile.replace(/_test\.rb$/, ".rb")).replace(/\.ts$/, "");
  return [`${base}.test.ts`, `${base}.system.test.ts`];
}

export interface TsMember {
  owner: string | null;
  side: "static" | "instance" | "any";
  name: string;
}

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

async function readIfExists(file: string): Promise<string | null> {
  return (await File.isExistAsync(file)) ? File.readAsync(file) : null;
}

export async function compareApp(
  app: Pick<App, "tsRoot">,
  rubyFiles: Record<string, RubyFile>,
): Promise<FileResult[]> {
  const results: FileResult[] = [];
  for (const [rubyFile, info] of Object.entries(rubyFiles)) {
    if (rubyFile.startsWith("test/")) {
      if (info.tests.length === 0) continue;
      let tsFile: string | null = null;
      for (const f of rubyTestFileToTs(rubyFile)) {
        if (await File.isExistAsync(File.join(app.tsRoot, f))) {
          tsFile = f;
          break;
        }
      }
      const titles = new Set<string>();
      const pending = new Set<string>();
      if (tsFile) {
        const source = await File.readAsync(File.join(app.tsRoot, tsFile));
        const lines = source.split("\n");
        const { testCases } = extractTestsFromSource(
          source,
          tsFile,
          undefined,
          undefined,
          undefined,
          () => {},
        );
        for (const tc of testCases) {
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
        tsFile,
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
    const source = await readIfExists(File.join(app.tsRoot, tsFile));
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

const LOAD_EXTRACTOR = [
  'abort "ruby >= 3.3 is needed, this is #{RUBY_VERSION}" if (RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) < 0',
  'begin; require "prism"; rescue LoadError; abort "the prism gem is needed: gem install prism"; end',
  "load ARGV.shift",
].join("; ");

export async function extractRuby(
  rubyRoot: string,
  ruby = "ruby",
): Promise<Record<string, RubyFile>> {
  const extractor = File.join(import.meta.dirname, "extract-ruby-app.rb");
  const [out, err, status] = await Open3.capture3(
    ruby,
    "-e",
    LOAD_EXTRACTOR,
    extractor,
    rubyRoot,
  ).catch((error: Error) => {
    throw new ParityError(`ruby >= 3.3 is needed to read the Rails app: ${error.message}`);
  });
  if (!status.isSuccess()) throw new ParityError(err.trim());
  return JSON.parse(String(out)) as Record<string, RubyFile>;
}

function pct(matched: number, total: number): number {
  return total === 0 ? 100 : (matched / total) * 100;
}

function flagValue(args: string[], flag: string): number | undefined {
  const i = args.indexOf(flag);
  if (i === -1) return undefined;
  const value = Number(args[i + 1]?.trim() || NaN);
  if (Number.isNaN(value)) {
    throw new ParityError(`${flag} needs a numeric percentage`);
  }
  return value;
}

function surfacesFor(app: App, args: string[]): readonly Surface[] {
  const named = args.filter(
    (a, i) => !a.startsWith("-") && !["--min-api", "--min-tests"].includes(args[i - 1]),
  );
  for (const name of named) {
    if (!SURFACES.some((s) => s === name)) {
      throw new ParityError(`unknown surface ${name}; known: ${SURFACES.join(", ")}`);
    }
  }
  return named.length === 0 ? app.surfaces : SURFACES.filter((s) => named.includes(s));
}

function floorsFor(surfaces: readonly Surface[], args: string[]): Partial<Record<Surface, number>> {
  const unknown = args.find((a) => a.startsWith("-") && !OPTIONS.includes(a));
  if (unknown !== undefined) {
    throw new ParityError(`unknown option ${unknown}; known: ${OPTIONS.join(", ")}`);
  }
  const floors: Partial<Record<Surface, number>> = {
    api: flagValue(args, "--min-api"),
    tests: flagValue(args, "--min-tests"),
  };
  for (const surface of SURFACES) {
    if (floors[surface] === undefined) continue;
    if (!surfaces.includes(surface)) {
      throw new ParityError(`--min-${surface} is given, but the ${surface} surface is not run`);
    }
    if (args.includes("--json")) {
      throw new ParityError(`--json checks no minimum; run --min-${surface} without it`);
    }
  }
  return floors;
}

export async function main(app: App, args: string[]): Promise<number> {
  const { name } = app;
  const surfaces = surfacesFor(app, args);
  const floors = floorsFor(surfaces, args);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  const kinds = (["api", "test"] as const).filter((kind) =>
    surfaces.includes(kind === "api" ? "api" : "tests"),
  );
  const results =
    kinds.length === 0
      ? []
      : (await compareApp(app, await extractRuby(app.rubyRoot))).filter((r) =>
          kinds.includes(r.kind),
        );
  const gems = surfaces.includes("deps") ? await compareGems(app.rubyRoot) : null;
  if (args.includes("--json")) {
    console.log(JSON.stringify([...results, ...(gems ?? [])], null, 2));
    return 0;
  }
  let status = 0;
  for (const kind of kinds) {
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
    const min = floors[kind === "api" ? "api" : "tests"];
    if (min !== undefined && share < min) {
      console.error(`${name} ${kind} parity ${share.toFixed(1)}% is below --min ${min}%`);
      status = 1;
    }
  }
  if (gems) reportGems(name, gems, args.includes("--missing"));
  return status;
}
