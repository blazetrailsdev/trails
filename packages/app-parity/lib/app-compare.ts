import * as ts from "typescript-5";
import { DEFAULT_SURFACES, SURFACES, type Surface } from "./config.js";
import { FILTER_MACROS, filterName, matchFilters, matchPermits, tsFilters } from "./controllers.js";
import { declaredNames, type Filter, type TsFilters } from "./controllers.js";
import { exportedName, rubyFileToTs, rubyMethodToTs, snakeToCamel } from "./conventions.js";
import { DATABASE_YML, isSchemaFile, mergeDatabases, migrationsDatabase } from "./databases.js";
import type { DatabaseRow, Databases } from "./databases.js";
import { compareGems, gemItems, parseLockfile, readGemOwners, reportGems } from "./deps.js";
import { ExtractCache, filterMacros } from "./extract-cache.js";
import { scoreLocalGems } from "./gem-compare.js";
import { appInflector, type InflectionCall } from "./inflections.js";
import { jobItems, jobKind, linkMailerViews } from "./jobs.js";
import { LEVELS, SURFACE_LEVELS, configuredGlobs, globOf } from "./levels.js";
import { isSpec, isSurfaceDisabled, levelOf, roleOf } from "./levels.js";
import type { FloorsConfig, Level, LevelMacros, ResolvedLevels } from "./levels.js";
import type { App } from "./load-config.js";
import { compareMacros, compareModels, tsMacros, type TsMacro } from "./models.js";
import { ParityError } from "./parity-error.js";
import { APPLICATION, railsLines, readRails } from "./rails-version.js";
import { readReadiness, readinessLines } from "./readiness.js";
import type { CallFile, Inflections, Names, RailsManifest, Readiness } from "./readiness.js";
import {
  buildReport,
  drilldown,
  formatPct,
  levelLine,
  overallLine,
  sublevelLines,
  surfaceLines,
  unusedLines,
  type LevelReport,
  type Report,
} from "./report.js";
import { compareRoutes, type RubyRoute } from "./routes.js";
import { joinSpecs, matchTests, type RubyTest, type SharedExamples, type TsTest } from "./rspec.js";
import type { RubyMigration } from "./scaffold-schema.js";
import { UNINFLECTED, compareSchema, readStructures, schemaItems } from "./schema.js";
import { unreadTables, type RubySchema } from "./schema.js";
import { compareSettings, type RubySetting } from "./settings.js";
import { loadActiveSupport } from "./optional-peers.js";
import { File, Open3, globFiles } from "./sibling.js";
import { exportedNames, seatOf, staticClasses } from "./static-classes.js";
import { taskItems, tsTasks, type RakeTask } from "./tasks.js";
import { extractTestsFromSource } from "./test-compare/extract-ts-core.js";
import { normalize } from "./test-compare/normalize.js";
import { skippedMethods, unreadFiles, unreadLines } from "./unread.js";
import { compareTemplates } from "./views.js";
import { raiseFloors } from "./write-floors.js";

const VALUE_OPTIONS = ["--level", "--surface", ...SURFACES.map((s) => `--min-${s}`)];
const OPTIONS = ["--all", "--json", "--missing", "--readiness", "--write-floors", ...VALUE_OPTIONS];

type Floors = { [S in Surface]?: number };

const TEST_CALL = /^\s*(it|test)(\.\w+)*(\([^)]*\))?\(/;

export interface RubyMixin {
  macro: "include" | "extend";
  names: string[];
  line: number;
  source?: string;
}

export interface RubyOwner {
  class: boolean;
  abstract: "primary" | boolean;
  superclass: string | null;
  line: number;
  concern?: boolean;
  namespace?: boolean;
  table?: string;
  fields?: RubyField[];
  values?: { name: string; line: number; value: RubyLiteral }[];
  isExtended?: boolean;
  mixins?: RubyMixin[];
}

export type RubyLiteral =
  string | number | boolean | null | RubyLiteral[] | { [key: string]: RubyLiteral };

export type RubyType =
  | string
  | null
  | { const: string }
  | { any: RubyType[] }
  | { array: RubyType }
  | { hash: [RubyType, RubyType] };

export interface RubyField {
  name: string;
  readonly: boolean;
  type: RubyType;
  line: number;
  default?: RubyLiteral;
}

export interface RubyParam {
  kind: "req" | "opt" | "rest" | "keyreq" | "key" | "keyrest" | "block";
  name: string | null;
  names?: string[];
  default?: unknown;
}

export interface RubyMethod {
  owner: string;
  name: string;
  singleton: boolean;
  scope?: boolean;
  action?: boolean;
  line: number;
  class_method?: boolean;
  params?: RubyParam[];
}

export interface RubyMacro {
  macro: string;
  name: string;
  options: Record<string, unknown>;
  line: number;
  block?: boolean;
  joined?: boolean;
  hook?: boolean;
  statements?: MachineStatement[];
  constant?: string;
}

export type MachineStatement =
  | { call: null; source: string; line: number; statements: MachineStatement[] }
  | {
      call: string;
      args: unknown[];
      options: Record<string, unknown>;
      line: number;
      block: boolean;
      statements?: MachineStatement[];
    };

export interface RubyFile {
  methods: RubyMethod[];
  tests: RubyTest[];
  shared?: SharedExamples[];
  filters?: (Filter & { line: number; owner?: string })[];
  permits?: { name: string; line: number }[];
  schema?: RubySchema | null;
  models?: Record<string, RubyMacro[]>;
  concerns?: Record<string, RubyMacro[]>;
  machines?: Record<string, RubyMacro[]>;
  macros?: Record<string, RubyMacro[]>;
  owners?: Record<string, RubyOwner>;
  settings?: RubySetting[];
  loadDefaults?: string | null;
  tasks?: RakeTask[];
  migration?: RubyMigration | null;
  environments?: Record<string, DatabaseRow[]> | string;
  databases?: Databases;
  routes?: RubyRoute[];
}

type TsPort = TsFilters & {
  members: TsMember[];
  declared: string[];
  exported: string[];
  macros: TsMacro[];
  tasks: string[];
};
export type Kind =
  | "action"
  | "filter"
  | "permitted key"
  | "method"
  | "class"
  | "macro"
  | "option"
  | "setting"
  | "initializer"
  | "migration"
  | "declaration"
  | "default"
  | "stream"
  | "template"
  | "partial"
  | "layout"
  | "helper"
  | "route"
  | "task";

export interface ItemResult {
  name: string;
  line: number;
  status: "matched" | "missing" | "mismatched" | "skipped" | "blocked" | "unresolved";
  kind?: Kind;
  blocked?: string;
  detail?: string;
  presenceOnly?: string[];
  setting?: string;
  route?: string;
  unreadCalls?: number;
  gem?: string;
  renamed?: string;
  views?: FileResult[];
  interpolated?: boolean;
}

export interface FileResult {
  rubyFile: string;
  tsFile: string | null;
  surface: Surface;
  level?: Level;
  items: ItemResult[];
  extra: string[];
  unsupported?: string;
}

export function rubyTestFileToTs(
  rubyFile: string,
  rubyFiles: Readonly<Record<string, Pick<RubyFile, "tests">>> = {},
): string[] {
  const base = rubyFileToTs(rubyFile.replace(/_(test|spec)\.rb$/, ".rb")).replace(/\.ts$/, "");
  const inTest = base.replace(/(^|\/)spec\//, "$1test/");
  if (!rubyFile.endsWith("_spec.rb") || inTest === base) {
    const [, dir = "", name] = /^(.*\/)?test_([^/]+)(?<!_test)\.rb$/.exec(rubyFile) ?? [];
    const own = [`${base}.test.ts`, `${base}.system.test.ts`];
    if (name === undefined || rubyFiles[`${dir}${name}_test.rb`]?.tests.length > 0) return own;
    const bare = rubyFileToTs(`${dir}${name}.rb`).replace(/\.ts$/, "");
    return [`${bare}.test.ts`, `${bare}.system.test.ts`, ...own];
  }
  const twin = rubyFile.replace(/(^|\/)spec\//, "$1test/").replace(/_spec\.rb$/, "_test.rb");
  const shared = [`${inTest}.test.ts`, `${inTest}.system.test.ts`];
  const own = [`${base}.test.ts`, `${base}.spec.ts`];
  return rubyFiles[twin]?.tests.length > 0 ? own : [...shared, ...own];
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
    if (ts.isAsExpression(e)) return moduleObjects(e.expression);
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
        const side = owner.endsWith("ClassMethods") ? "static" : "instance";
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
  for (const [path, { members: own }] of staticClasses(sf)) addClassLike(path, own);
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

export function isPorted(
  m: RubyMethod,
  members: readonly TsMember[],
  declared: readonly string[] = [],
  rubyOwners: readonly string[] = [],
): boolean {
  const candidates = candidatesFor(m);
  const side = m.singleton || /(^|::)ClassMethods$/.test(m.owner) ? "static" : "instance";
  const named = [...new Set(members.flatMap((t) => (t.owner === null ? [] : [t.owner])))];
  const owners = new Set(named.filter((name) => !name.includes("::")));
  const seat = seatOf(m.owner, rubyOwners, [...owners, ...declared], named);
  const owner = exportedName(m.owner, rubyOwners, [...owners, ...declared]);
  const isLone = !owners.has(owner) && !declared.includes(owner) && owners.size === 1;
  return members.some(
    (t) =>
      candidates.includes(t.name) &&
      (t.side === "any" || t.side === side) &&
      (t.owner === null || [owner, seat].includes(t.owner) || (isLone && owners.has(t.owner))),
  );
}

export function candidatesFor(m: RubyMethod): string[] {
  if (m.scope) return [snakeToCamel(m.name)];
  return rubyMethodToTs(m.name) ?? [];
}

async function readIfExists(file: string): Promise<string | null> {
  return (await File.isExistAsync(file)) ? File.readAsync(file) : null;
}

function tsTests(source: string, file: string): TsTest[] {
  const lines = source.split("\n");
  const found = extractTestsFromSource(source, file, undefined, undefined, undefined, () => {});
  return found.testCases
    .filter((tc) => TEST_CALL.test(lines[tc.line - 1] ?? ""))
    .map(({ ancestors, description, pending = false }) => ({
      groups: normalize(ancestors.filter(Boolean).join(" ")),
      title: normalize(description),
      isPending: pending,
    }));
}

function classItems(
  { owners = {}, models = {} }: RubyFile,
  members: readonly { owner?: string }[],
  { declared, exported }: TsPort,
  isModelsRun: boolean,
): ItemResult[] {
  const rubyOwners = Object.keys(owners);
  const counted = new Set(members.map((m) => m.owner));
  const declaring = isModelsRun ? Object.keys(models).filter((o) => models[o].length > 0) : [];
  for (const owner of declaring) counted.add(owner);
  const rest = rubyOwners.filter((owner) => !counted.has(owner) && !owners[owner].namespace);
  const taken = new Set(
    rubyOwners.filter((o) => counted.has(o)).map((o) => exportedName(o, rubyOwners, exported)),
  );
  return rest.map((owner) => {
    const name = exportedName(owner, rubyOwners, exported);
    const isExported = exported.includes(name) && !taken.has(name);
    const isSeated = seatOf(owner, rubyOwners, declared, exported) !== undefined;
    if (!isSeated) taken.add(name);
    const status = isSeated || isExported ? "matched" : "missing";
    return { name: owner, line: owners[owner].line, kind: "class", status };
  });
}

function controllerItems(info: RubyFile, port: TsFilters, levels: ResolvedLevels): ItemResult[] {
  const { permits = [] } = info;
  const macros = [...FILTER_MACROS, ...(levels.controllers.filters ?? [])];
  const filters = (info.filters ?? []).filter((f) => macros.includes(f.macro));
  const matched = matchFilters(filters, port.filters);
  const permitted = matchPermits(permits, port.permits);
  const item = (name: string, line: number, kind: Kind, isMatched: boolean): ItemResult => {
    return { name, line, kind, status: isMatched ? "matched" : "missing" };
  };
  return [
    ...filters.map((f, i) => item(filterName(f), f.line, "filter", matched[i])),
    ...permits.map((p, i) => item(`permit ${p.name}`, p.line, "permitted key", permitted[i])),
  ];
}

function calledMacros({ macros = {} }: RubyFile, listed: LevelMacros): typeof macros {
  const rows = Object.entries(macros).map(([owner, calls]) => {
    return [owner, calls.filter(({ macro }) => Object.hasOwn(listed, macro))] as const;
  });
  return Object.fromEntries(rows.filter(([, calls]) => calls.length > 0));
}

function kindOf(level: Level, m: RubyMethod, rubyFile: string): { kind?: Kind } {
  if (level === "jobs") return { kind: jobKind(rubyFile, m.owner, m.name, m.action) };
  if (level === "views")
    return { kind: /(^|\/)app\/helpers\//.test(rubyFile) ? "helper" : "method" };
  if (level === "controllers") return { kind: m.action ? "action" : "method" };
  return {};
}

export async function compareApp(
  app: Pick<App, "tsRoot" | "levels">,
  rubyFiles: Record<string, RubyFile>,
  cache: ExtractCache = new ExtractCache(),
  isModelsRun = true,
): Promise<FileResult[]> {
  const results: FileResult[] = [];
  for (const [rubyFile, info] of Object.entries(rubyFiles)) {
    if (roleOf(rubyFile, app.levels) === "tests") {
      if (info.tests.length === 0) continue;
      let tsFile: string | null = null;
      for (const f of rubyTestFileToTs(rubyFile, rubyFiles)) {
        if (await File.isExistAsync(File.join(app.tsRoot, f))) {
          tsFile = f;
          break;
        }
      }
      let port: TsTest[] = [];
      if (tsFile) {
        const file = tsFile;
        const source = await File.readAsync(File.join(app.tsRoot, file));
        port = await cache.fetchTs(file, source, () => tsTests(source, file));
      }
      const { statuses, extra } = matchTests(info.tests, port);
      const items = info.tests.map(({ name, line, interpolated }, i): ItemResult => ({
        name,
        line,
        ...(interpolated ? { interpolated } : {}),
        status: statuses[i],
      }));
      results.push({ rubyFile, tsFile, surface: "tests", items, extra });
      continue;
    }
    if ((info.schema ?? info.settings ?? info.routes ?? info.databases) !== undefined) continue;
    const methods = info.methods.filter((m) => candidatesFor(m).length > 0);
    const level = levelOf(rubyFile, app.levels);
    const tsFile = rubyFileToTs(rubyFile);
    const source = await readIfExists(File.join(app.tsRoot, tsFile));
    const { macros: listed = {} } = level === "jobs" || level === "other" ? app.levels[level] : {};
    const names = { declared: [], exported: [] };
    let port: TsPort = { members: [], ...names, filters: [], permits: [], macros: [], tasks: [] };
    if (source !== null) {
      port = await cache.fetchTs(tsFile, source, () => {
        const sf = ts.createSourceFile(tsFile, source, ts.ScriptTarget.ESNext, false);
        return {
          members: tsDeclaredMembers(source, tsFile),
          declared: declaredNames(sf),
          exported: [...exportedNames(sf), ...staticClasses(sf).keys()],
          ...tsFilters(source, tsFile, filterMacros(app.levels)),
          macros: tsMacros(source, tsFile, listed),
          tasks: RAKE.test(rubyFile) ? tsTasks(sf) : [],
        };
      });
    }
    const rubyOwners = Object.keys(info.owners ?? {});
    const items = methods.map((m): ItemResult => ({
      name: `${m.owner}${m.singleton ? "." : "#"}${m.name}`,
      line: m.line,
      ...kindOf(level, m, rubyFile),
      status: isPorted(m, port.members, port.declared, rubyOwners) ? "matched" : "missing",
    }));
    items.unshift(...taskItems(info.tasks ?? [], port.tasks));
    const macros: ItemResult[] = [];
    if (level === "controllers") macros.push(...controllerItems(info, port, app.levels));
    if (level === "jobs")
      macros.push(...jobItems(rubyFile, info.filters ?? [], port.filters, listed));
    const lines = new Set(macros.map((item) => item.line));
    const filters = (info.filters ?? []).filter((f) => lines.has(f.line));
    const called = calledMacros(info, listed);
    const spelled = Object.keys(listed).map((macro) => snakeToCamel(macro));
    const written = port.macros.filter(({ macro }) => spelled.includes(macro));
    const context = { appMacros: listed, owners: info.owners, declared: port.declared };
    const compared = compareMacros(called, written, context);
    macros.push(...compared.items);
    const counted = [...methods, ...filters, ...Object.keys(called).map((owner) => ({ owner }))];
    items.push(...macros, ...classItems(info, counted, port, isModelsRun));
    if (items.length === 0 && compared.extra.length === 0) continue;
    results.push({
      rubyFile,
      tsFile: source === null ? null : tsFile,
      surface: "api",
      items,
      extra: compared.extra,
    });
  }
  return results;
}

const RUBY_CHECK = [
  'abort "ruby >= 3.3 is needed, this is #{RUBY_VERSION}" if (RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) < 0',
  'begin; require "prism"; rescue LoadError; abort "the prism gem is needed: gem install prism"; end',
].join("; ");

const RAKE_GLOB = "lib/tasks/**/*.rake";

const RAKE = /\.rake$/;

const RUBY_GLOB = `{{{app,lib,test,spec}/**/*,db/*schema,config/{application,routes,{environments,initializers,routes}/**/*}}.rb,${RAKE_GLOB}}`;

const OWN_SORBET = /^(?:(?:class|module)\s+T\b(?!::)|T\s*=[^=~]|\s*def\s+(?:self\.)?sig\b)/m;

async function claimedFiles(rubyRoot: string, levels: ResolvedLevels, base = RUBY_GLOB) {
  const claims = configuredGlobs(levels).filter((c) => base === RUBY_GLOB || c.level !== "schema");
  const globs = [base, ...claims.map(({ glob }) => globOf(glob))];
  const found = await Promise.all(globs.map((glob) => globFiles(rubyRoot, glob)));
  return [...new Set(found.flat())];
}

async function sorbetStructs(
  rubyRoot: string,
  levels: ResolvedLevels,
  cache: ExtractCache,
): Promise<string[] | null> {
  const files = (await claimedFiles(rubyRoot, levels)).filter((f) => f.endsWith(".rb"));
  const sources = await Promise.all(files.map((f) => File.readAsync(File.join(rubyRoot, f))));
  if (sources.some((source) => OWN_SORBET.test(source))) return null;
  if (!sources.some((source) => /\bT::\w*Struct\b/.test(source))) return [];
  const byFile = Object.fromEntries(files.map((f, i) => [f, sources[i]]));
  const read = await extractCalls<Record<string, string | true>>("structs", byFile, cache);
  const classes = new Map(Object.values(read).flatMap((found) => Object.entries(found)));
  const isStruct = (name: string, seen: readonly string[] = []): boolean => {
    const superclass = classes.get(name);
    if (typeof superclass !== "string" || seen.includes(name)) return superclass === true;
    const nesting = superclass.startsWith("::") ? [] : name.split("::").slice(0, -1);
    const parent = [...nesting.map((_, i) => nesting.slice(0, nesting.length - i)), []]
      .map((scope) => [...scope, superclass.replace(/^::/, "")].join("::"))
      .find((constant) => classes.has(constant));
    return parent !== undefined && isStruct(parent, [...seen, name]);
  };
  return [...classes.keys()].filter((name) => classes.get(name) !== true && isStruct(name)).sort();
}

export async function parseRuby(
  levels: ResolvedLevels,
  files: Readonly<Record<string, readonly [level: string, source: string]>>,
  ruby = "ruby",
  structs: readonly string[] | null = [],
): Promise<Record<string, RubyFile>> {
  const [models, jobs, other] = [levels.models, levels.jobs, levels.other].map(({ macros }) =>
    Object.keys(macros ?? {}),
  );
  const sorbet = structs ? ["sorbet", ...structs] : [];
  const macros = { filters: filterMacros(levels), models, levels: [...jobs, ...other], sorbet };
  const args = [File.join(import.meta.dirname, "extract-ruby-app.rb"), JSON.stringify(macros)];
  return JSON.parse(await runRuby(ruby, "load ARGV.shift", args, JSON.stringify(files)));
}

export async function extractRuby(
  { rubyRoot, levels }: Pick<App, "rubyRoot" | "levels">,
  cache: ExtractCache = new ExtractCache(),
  ruby = "ruby",
): Promise<Record<string, RubyFile>> {
  const structs = await sorbetStructs(rubyRoot, levels, cache);
  const read = async (side: string, files: string[], levelFor: (file: string) => string) => {
    const sources = await Promise.all(files.map((f) => File.readAsync(File.join(rubyRoot, f))));
    const parse = (missed: Record<string, string>): Promise<Record<string, RubyFile>> => {
      const given = Object.entries(missed).map(([f, source]) => [f, [levelFor(f), source]]);
      return parseRuby(levels, Object.fromEntries(given), ruby, structs);
    };
    const byFile = Object.fromEntries(files.map((f, i) => [f, sources[i]]));
    return cache.fetch([side, ...(structs ?? ["own T"])].join(" "), byFile, parse);
  };
  const configured = await globFiles(rubyRoot, DATABASE_YML);
  const config = await read("databases", configured, () => "databases");
  const { environments } = config[DATABASE_YML] ?? {};
  const databases = await mergeDatabases(rubyRoot, environments, levels.schema);
  const named = (databases?.configs ?? []).flatMap((database) => database.dumps);
  const present = await Promise.all(named.map((f) => globFiles(rubyRoot, f)));
  const dumps = present.flat().filter((f) => /\.rb$/.test(f));
  const files = (await claimedFiles(rubyRoot, levels))
    .filter((f) => !dumps.includes(f) && !migrationsDatabase(f, databases))
    .filter((f) => {
      if (roleOf(f, levels) !== "schema") return /\.(rb|rake)$/.test(f);
      return /^(?!.*migrate\/).*schema\.rb$/.test(f) && isSchemaFile(f, levels, databases);
    })
    .sort();
  const readerOf = (f: string): string => {
    const role = roleOf(f, levels);
    return role === "tests" && isSpec(f, levels) ? "spec" : role;
  };
  const extracted = {
    ...(await read("schema", dumps, () => "schema")),
    ...(await read("ruby", files, readerOf)),
    ...(databases && { [DATABASE_YML]: { methods: [], tests: [], databases } }),
  };
  const sorted = Object.entries(extracted).sort(([a], [b]) => (a < b ? -1 : 1));
  return joinSpecs(Object.fromEntries(sorted), levels.tests.nameJoin);
}

async function readManifest({ manifest }: App): Promise<RailsManifest | undefined> {
  if (manifest === undefined || !(await File.isFileAsync(manifest))) return undefined;
  return JSON.parse(await File.readAsync(manifest)) as RailsManifest;
}

export async function requireManifest(app: App): Promise<RailsManifest> {
  const rails = await readManifest(app);
  if (rails) return rails;
  throw new ParityError(`no Rails manifest at ${app.manifest ?? "the unset readiness.manifest"}`);
}

export async function openCache(app: App): Promise<ExtractCache> {
  const versions = await runRuby("ruby", "print RUBY_DESCRIPTION, Prism::VERSION", []);
  return ExtractCache.open(app, versions);
}

function extractCalls<T>(
  side: "calls" | "inflections" | "routes" | "structs",
  byFile: Record<string, string>,
  cache: ExtractCache,
  structs: readonly string[] | null = null,
): Promise<Record<string, T>> {
  const args = [File.join(import.meta.dirname, "extract-rails-calls.rb"), side];
  if (structs) args.push("sorbet", ...structs);
  return cache.fetch(args.slice(1).join(" "), byFile, async (missed) =>
    JSON.parse(await runRuby("ruby", "load ARGV.shift", args, JSON.stringify(missed))),
  );
}

const INFLECTIONS = "config/initializers/inflections.rb";

export async function readInflections(
  { rubyRoot }: Pick<App, "rubyRoot">,
  cache: ExtractCache = new ExtractCache(),
): Promise<Inflections> {
  const source = await readIfExists(File.join(rubyRoot, INFLECTIONS));
  type Read = { acronyms: string[]; rules: InflectionCall[] };
  const byFile: Record<string, string> = source === null ? {} : { [INFLECTIONS]: source };
  const read = await extractCalls<Read>("inflections", byFile, cache);
  const { acronyms, rules } = read[INFLECTIONS] ?? { acronyms: [], rules: [] };
  const inflector = await loadActiveSupport().then(
    (activeSupport) => appInflector(activeSupport, rules),
    () => UNINFLECTED,
  );
  return { acronyms, inflector };
}

const CALLS_GLOB = `{app/**/*.{rb,erb,jbuilder,builder,ruby},{lib,test,spec,config}/**/*.rb,${RAKE_GLOB}}`;

export async function readCalls(
  app: App,
  cache: ExtractCache,
  rubyFiles: Readonly<Record<string, RubyFile>>,
): Promise<[Record<string, CallFile>, Names]> {
  const { rubyRoot, levels } = app;
  const columns: Record<string, Set<string>> = {};
  const structures = await readStructures(app, rubyFiles);
  for (const { schema } of [...Object.values(rubyFiles), ...structures]) {
    for (const { name } of schema ? schemaItems(schema, UNINFLECTED) : []) {
      const [, table, column] = /^(\w+)\.(\w+)$/.exec(name) ?? [];
      if (table !== undefined) (columns[table] ??= new Set(["id"])).add(column);
    }
  }
  const files = (await claimedFiles(rubyRoot, levels, CALLS_GLOB))
    .filter((f) => /\.(rb|rake|erb|jbuilder|builder|ruby)$/.test(f))
    .sort();
  const sources = await Promise.all(files.map((f) => File.readAsync(File.join(rubyRoot, f))));
  const byFile = Object.fromEntries(files.map((f, i) => [f, sources[i]]));
  const drawn = Object.entries(byFile).filter(
    ([file]) => file === INFLECTIONS || roleOf(file, levels) === "routes",
  );
  const all = JSON.stringify(Object.fromEntries(drawn));
  type Drawn = Required<Pick<Names, "routes" | "deviseScopes">>;
  const { all: named } = await extractCalls<Drawn>("routes", { all }, cache);
  const inflections = await readInflections({ rubyRoot }, cache);
  const structs = await sorbetStructs(rubyRoot, levels, cache);
  const calls = await extractCalls<CallFile>("calls", byFile, cache, structs);
  const gemOf = await readGemOwners(rubyRoot, levels);
  const lockfile = await readIfExists(File.join(rubyRoot, "Gemfile.lock"));
  const gems = new Set(parseLockfile(lockfile ?? "").gems.keys());
  const unread = structures.flatMap(unreadTables);
  return [calls, { columns, unread, ...named, gemOf, gems, ...inflections }];
}

export async function runRuby(ruby: string, script: string, args: string[], stdinData = "") {
  const [out, err, status] = await Open3.capture3(ruby, "-e", `${RUBY_CHECK}; ${script}`, ...args, {
    stdinData,
  }).catch((error: Error) => {
    throw new ParityError(`ruby >= 3.3 is needed to read the Rails app: ${error.message}`);
  });
  if (!status.isSuccess()) throw new ParityError(err.trim());
  return String(out);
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
  const named = args.flatMap((a, i) => {
    if (a === "--surface") return [args[i + 1] ?? ""];
    return a.startsWith("-") || VALUE_OPTIONS.includes(args[i - 1]) ? [] : [a];
  });
  for (const name of named) {
    if (!SURFACES.some((s) => s === name)) {
      throw new ParityError(`unknown surface ${name}; known: ${SURFACES.join(", ")}`);
    }
  }
  if (named.length > 0) return SURFACES.filter((s) => named.includes(s));
  return SURFACES.filter((s) => {
    if (DEFAULT_SURFACES.some((d) => d === s)) return true;
    return app.surfaces ? app.surfaces.includes(s) : s === "models";
  });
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

function floorsFor(surfaces: readonly Surface[], levels: ResolvedLevels, args: string[]): Floors {
  const unknown = args.find((a) => a.startsWith("-") && !OPTIONS.includes(a));
  if (unknown !== undefined) {
    throw new ParityError(`unknown option ${unknown}; known: ${OPTIONS.join(", ")}`);
  }
  for (const flag of ["--json", "--level"]) {
    if (args.includes("--write-floors") && args.includes(flag)) {
      throw new ParityError(`${flag} checks no floor; run --write-floors without it`);
    }
  }
  const floors: Floors = {};
  for (const surface of SURFACES) {
    floors[surface] = flagValue(args, `--min-${surface}`);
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

export function isAboveFloor(
  label: string,
  score: number | null,
  floor: number | undefined,
): boolean {
  if (floor === undefined) return true;
  if (score === null) {
    console.error(`${label} has nothing to count, so its floor of ${floor}% is not checked`);
    return true;
  }
  if (score >= floor) return true;
  console.error(`${label} parity ${formatPct(score)} is below the floor of ${floor}%`);
  return false;
}

export async function writeFloors(app: App, report: Report): Promise<void> {
  const { configFile, levels, surfaces } = app;
  if (configFile === undefined) throw new ParityError("--write-floors needs a parity.config.ts");
  const scores: FloorsConfig = {};
  for (const surface of SURFACES) {
    if (isSurfaceDisabled(surface, levels) || surfaces?.includes(surface) === false) continue;
    const own = report.surfaces[surface];
    const isOwn = surface === "api" || surface === "models";
    const checked = own && (isOwn ? own : report.levels[SURFACE_LEVELS[surface][0]]);
    if (checked && checked.score !== null) scores[surface] = checked.score;
  }
  const { source, raised } = raiseFloors(await File.readAsync(configFile), configFile, scores);
  const written = Object.entries(raised).map(([surface, floor]) => `${surface} ${floor}%`);
  if (written.length > 0) await File.writeAsync(configFile, source);
  console.log(written.length > 0 ? `raised floors: ${written.join(", ")}` : "no floor to raise");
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
  const isReadinessRun = args.includes("--readiness");
  if (isReadinessRun && !isRubyRead) throw new ParityError("--readiness reads more than deps");
  let readiness: Readiness | undefined;
  let rubyFiles: Record<string, RubyFile> = {};
  const left: Pick<Report, "unread" | "skippedMethods"> = {};
  const results: FileResult[] = [];
  if (isRubyRead) {
    const rails = isReadinessRun ? await requireManifest(app) : await readManifest(app);
    const cache = await openCache(app);
    rubyFiles = await extractRuby(app, cache);
    const isModelsRun = app.surfaces?.includes("models") ?? true;
    results.push(...(await compareApp(app, rubyFiles, cache, isModelsRun)));
    results.push(...(await compareTemplates(app)));
    linkMailerViews(results);
    results.push(...(await compareSettings(app, rubyFiles, cache, rails?.entities)));
    if (surfaces.includes("api") && (only === undefined || only === "routes")) {
      results.push(...(await compareRoutes(app, rubyFiles)));
    }
    if (surfaces.includes("models") || surfaces.includes("schema")) {
      const inflections = await readInflections(app, cache);
      if (surfaces.includes("models")) {
        results.push(...(await compareModels(app, rubyFiles, inflections, cache)));
      }
      if (surfaces.includes("schema")) {
        results.push(...(await compareSchema(app, rubyFiles, cache, inflections.inflector)));
      }
    }
    if (isReadinessRun) {
      readiness = readReadiness(levels, rails!, ...(await readCalls(app, cache, rubyFiles)));
    }
    if (surfaces.includes("api") && only === undefined) {
      left.unread = await unreadFiles(app, rubyFiles);
      left.skippedMethods = skippedMethods(rubyFiles, levels);
    }
    await cache.save();
  }
  const isGemsRun = surfaces.includes("deps") && (only === undefined || only === "gems");
  const isDepsRun = isGemsRun && !isSurfaceDisabled("deps", levels);
  const gems = isDepsRun
    ? await scoreLocalGems(app, await compareGems(app.rubyRoot, app, await readManifest(app)))
    : undefined;
  if (gems) results.push(gemItems(gems));
  const rails = await readRails(app, rubyFiles[APPLICATION]);
  const report = { ...buildReport(name, levels, surfaces, results), rails };
  for (const { level, glob } of configuredGlobs(levels)) {
    const isMatched = (await globFiles(app.rubyRoot, globOf(glob))).length > 0;
    if (!isMatched) report.levels[level]?.unmatched.push(glob);
  }
  const read = Object.entries(rubyFiles).map(([f, info]) => [levelOf(f, levels), info] as const);
  for (const level of isRubyRead ? (["models", "jobs", "other"] as const) : []) {
    const files = read.filter(([own]) => own === level);
    const rows = files.flatMap(([, { models, macros }]) =>
      Object.values((level === "models" ? models : macros) ?? {}).flat(),
    );
    const listed = Object.keys(levels[level].macros ?? {});
    const uncalled = listed.filter((name) => !rows.some(({ macro }) => macro === name));
    report.levels[level]?.uncalled.push(...uncalled);
  }
  if (only !== undefined) {
    const level = report.levels[only];
    if (!level) throw new ParityError(`the ${only} level is not in the surfaces run`);
    report.levels = { [only]: level };
    if (readiness) readiness.levels = { [only]: readiness.levels[only] };
  }
  if (readiness) report.readiness = readiness;
  if (gems) report.deps = gems;
  Object.assign(report, left);
  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  const entries = Object.entries(report.levels) as [Level, LevelReport][];
  const isDetailed = only !== undefined || args.includes("--missing");
  const isAll = args.includes("--all");
  for (const line of await railsLines(app, rails)) console.log(line);
  if (only === undefined) for (const line of surfaceLines(report, levels)) console.log(line);
  for (const [level, result] of entries) {
    if (level === "gems" && report.deps) {
      reportGems(name, report.deps, result, isDetailed);
    } else console.log(levelLine(name, level, result));
    for (const line of sublevelLines(result)) console.log(line);
    for (const line of unusedLines(result)) console.log(line);
    if (isDetailed && level !== "gems") {
      for (const line of drilldown(result, only === undefined, isAll)) console.log(line);
    }
  }
  if (only === undefined && isRubyRead) console.log(overallLine(report));
  if (readiness) console.log(readinessLines(name, readiness, isDetailed, isAll).join("\n"));
  for (const line of unreadLines(name, left, isDetailed, isAll)) console.log(line);
  const checks = entries.map(([level, { score }]) => {
    const surface = level === "gems" ? "deps" : SURFACES.find((s) => s === level);
    const isOverridden = surface && surface !== "models" && floors[surface] !== undefined;
    return isAboveFloor(`${name} ${level}`, score, isOverridden ? undefined : levels[level].floor);
  });
  if (only === undefined) {
    for (const surface of surfaces) {
      const isOwn = surface === "api" || surface === "models";
      const floor = floors[surface] ?? (isOwn ? app.floors?.[surface] : undefined);
      checks.push(
        isAboveFloor(`${name} ${surface}`, report.surfaces[surface]?.score ?? null, floor),
      );
    }
  }
  if (args.includes("--write-floors")) await writeFloors(app, report);
  return checks.every(Boolean) ? 0 : 1;
}
