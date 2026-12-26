import * as ts from "typescript-5";
import { DEFAULT_SURFACES, SURFACES, type Surface } from "./config.js";
import { rubyFileToTs, rubyMethodToTs, snakeToCamel } from "./conventions.js";
import { compareGems, reportGems } from "./deps.js";
import { LEVELS, isSurfaceDisabled, levelOf, type Level, type ResolvedLevels } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import {
  buildReport,
  drilldown,
  formatPct,
  levelLine,
  overallLine,
  unusedLines,
  type LevelReport,
} from "./report.js";
import { compareSchema, type RubySchema } from "./schema.js";
import { File, Open3 } from "./sibling.js";
import { extractTestsFromSource } from "./test-compare/extract-ts-core.js";
import { normalize } from "./test-compare/normalize.js";

interface RubyTest {
  name: string;
  line: number;
  interpolated?: boolean;
}

const VALUE_OPTIONS = ["--level", "--min-api", "--min-tests", "--min-schema"];
const OPTIONS = ["--json", "--missing", ...VALUE_OPTIONS];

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
  schema?: RubySchema | null;
  models?: Record<string, RubyMacro[]>;
}

export interface ItemResult {
  name: string;
  line: number;
  status: "matched" | "missing" | "mismatched" | "skipped";
  detail?: string;
  interpolated?: boolean;
}

export interface FileResult {
  rubyFile: string;
  tsFile: string | null;
  surface: Surface;
  items: ItemResult[];
  extra: string[];
  unsupported?: string;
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
      const statusOf = (t: RubyTest): ItemResult["status"] => {
        if (isIn(t, titles)) return "matched";
        return isIn(t, pending) ? "skipped" : "missing";
      };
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
        surface: "tests",
        items: info.tests.map((t) => ({ ...t, status: statusOf(t) })),
        extra,
      });
      continue;
    }
    const methods = info.methods.filter((m) => candidatesFor(m).length > 0);
    if (methods.length === 0) continue;
    const tsFile = rubyFileToTs(rubyFile);
    const source = await readIfExists(File.join(app.tsRoot, tsFile));
    const members = source ? tsDeclaredMembers(source, tsFile) : [];
    results.push({
      rubyFile,
      tsFile: source ? tsFile : null,
      surface: "api",
      items: methods.map((m) => ({
        name: `${m.owner}${m.singleton ? "." : "#"}${m.name}`,
        line: m.line,
        status: isPorted(m, members) ? "matched" : "missing",
      })),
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
  const named = args.filter((a, i) => !a.startsWith("-") && !VALUE_OPTIONS.includes(args[i - 1]));
  for (const name of named) {
    if (!SURFACES.some((s) => s === name)) {
      throw new ParityError(`unknown surface ${name}; known: ${SURFACES.join(", ")}`);
    }
  }
  if (named.length > 0) return SURFACES.filter((s) => named.includes(s));
  return app.surfaces?.includes("deps") ? SURFACES : DEFAULT_SURFACES;
}

function levelFor(args: string[]): Level | undefined {
  const i = args.indexOf("--level");
  if (i === -1) return undefined;
  const level = LEVELS.find((l) => l === args[i + 1]);
  if (level === undefined) {
    throw new ParityError(`unknown level ${args[i + 1] ?? ""}; known: ${LEVELS.join(", ")}`);
  }
  return level;
}

function floorsFor(
  surfaces: readonly Surface[],
  levels: ResolvedLevels,
  args: string[],
): Partial<Record<Surface, number>> {
  const unknown = args.find((a) => a.startsWith("-") && !OPTIONS.includes(a));
  if (unknown !== undefined) {
    throw new ParityError(`unknown option ${unknown}; known: ${OPTIONS.join(", ")}`);
  }
  const floors = {
    api: flagValue(args, "--min-api"),
    tests: flagValue(args, "--min-tests"),
    schema: flagValue(args, "--min-schema"),
  };
  for (const surface of DEFAULT_SURFACES) {
    if (floors[surface] === undefined) continue;
    if (!surfaces.includes(surface) || isSurfaceDisabled(surface, levels)) {
      throw new ParityError(`--min-${surface} is given, but the ${surface} surface is not run`);
    }
    for (const flag of ["--json", "--level"]) {
      if (args.includes(flag)) {
        throw new ParityError(`${flag} checks no minimum; run --min-${surface} without it`);
      }
    }
  }
  return floors;
}

function isAboveFloor(label: string, score: number | null, floor: number | undefined): boolean {
  if (floor === undefined) return true;
  if (score === null) {
    console.error(`${label} has nothing to count, so its floor of ${floor}% is not checked`);
    return true;
  }
  if (score >= floor) return true;
  console.error(`${label} parity ${formatPct(score)} is below the floor of ${floor}%`);
  return false;
}

export async function main(app: App, args: string[]): Promise<number> {
  const { name, levels } = app;
  const surfaces = surfacesFor(app, args);
  const only = levelFor(args);
  const floors = floorsFor(surfaces, levels, args);
  if (!(await File.isDirectoryAsync(app.rubyRoot))) {
    throw new ParityError(`the Rails app ${app.rubyRoot} is not a directory`);
  }
  const isRubyRead = surfaces.some((s) => s !== "deps");
  const rubyFiles = isRubyRead ? await extractRuby(app.rubyRoot) : {};
  for (const rubyFile of Object.keys(rubyFiles)) levelOf(rubyFile, levels);
  const results = await compareApp(app, rubyFiles);
  if (surfaces.includes("schema")) results.push(...(await compareSchema(app, rubyFiles)));
  const report = buildReport(name, levels, surfaces, results);
  if (only !== undefined) {
    const level = report.levels[only];
    if (!level) throw new ParityError(`the ${only} level is not in the surfaces run`);
    report.levels = { [only]: level };
  }
  const { gems } = report.levels;
  const isDepsRun = surfaces.includes("deps") && gems && gems.disabled === undefined;
  if (isDepsRun) report.deps = await compareGems(app.rubyRoot);
  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const entries = Object.entries(report.levels) as [Level, LevelReport][];
  for (const [level, result] of entries) {
    const isDetailed = only !== undefined || args.includes("--missing");
    if (level === "gems" && report.deps) reportGems(name, report.deps, isDetailed);
    else console.log(levelLine(name, level, result));
    for (const line of unusedLines(result)) console.log(line);
    if (isDetailed) {
      for (const line of drilldown(result, only === undefined)) console.log(line);
    }
  }
  if (only === undefined && isRubyRead) console.log(overallLine(report));
  const checks = entries.map(([level, { score }]) =>
    isAboveFloor(
      `${name} ${level}`,
      score,
      (level === "tests" || level === "schema") && floors[level] !== undefined
        ? undefined
        : levels[level].floor,
    ),
  );
  if (only === undefined) {
    for (const surface of surfaces) {
      const floor = floors[surface] ?? (surface === "api" ? app.apiFloor : undefined);
      checks.push(
        isAboveFloor(`${name} ${surface}`, report.surfaces[surface]?.score ?? null, floor),
      );
    }
  }
  return checks.every(Boolean) ? 0 : 1;
}
