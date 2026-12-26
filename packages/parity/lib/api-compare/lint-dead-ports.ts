#!/usr/bin/env -S pnpm exec tsx
/**
 * The dead-port ratchet (RFC 0423): a ported body no caller reaches, which every
 * other gate scores as ported. Three shapes, each a count per package:
 *
 *   - `uncalled`: an exported module-level function under a Rails name of the
 *     file's Ruby counterpart that nothing in any package's source names, tests
 *     aside: `connectionLease(pool)` beside nine `this._connectionLease()` calls
 *     (trails#5343). Only one Ruby makes private, or one that takes `this` and
 *     reopens no core class: an app calls any other, and the exports gate holds
 *     that it can.
 *   - `unwired`: the same function, not exported either, as sqlite3's
 *     `validateIndexLengthBang` before trails#6315: the abstract body runs.
 *   - `dualSpelling`: a class and another class or module it inherits from define one Ruby method under
 *     two of the spellings `rubyMethodToTs` accepts (`indexNameExists` under
 *     `isIndexNameExists`, trails#5752), so neither overrides the other.
 *
 * A reference is a use as a value: a call, an assignment onto a class, an entry
 * of a module object, or a namespace import used whole. An import, a re-export,
 * a `typeof` type and the function's own recursion are none.
 *
 * The counts are held to each package's dead-port-mark.json, only-shrink:
 * `--tighten` writes it DOWN, and a shape with no mark is held to zero.
 *
 *   pnpm parity:api:dead                    # gate
 *   pnpm parity:api:dead --report           # every finding, and each method that unrelated classes
 *                                           # spell two ways, which is advisory
 *   pnpm parity:api:dead:tighten            # narrow marks
 *   pnpm parity:api:dead --package <pkg>    # one package
 *
 * Run `pnpm parity:api` first so output/ts-api.json and rails-api.json are fresh.
 */
import { readFile, readdir } from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import ts from "typescript-5";
import type { ApiManifest, ClassInfo, PackageInfo } from "@blazetrails/parity/types";
import { PKG_DECL_PREFIX } from "@blazetrails/parity/types";
import { rubyFileToTs, rubyMethodToTsIgnoringSkip } from "../conventions.js";
import { parityConfig } from "../root.js";
import { readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { OUTPUT_DIR, PACKAGE_TREES, ROOT_DIR, packageSrcDir } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
import { loadManifests } from "./manifests.js";
import { scopeOf, scopedMarks } from "./scope.js";

export const description = "gate the dead-port ratchet: ported bodies no caller reaches";

/** The gate key of each package's `dead-port-mark.json`. */
export const MARK_GATE = "dead-port";

export const SHAPES = ["uncalled", "unwired", "dualSpelling"] as const;
export type Shape = (typeof SHAPES)[number];
export type Counts = Record<Shape, number>;

export interface Finding {
  package: string;
  shape: Shape;
  rubyName: string;
  /** Each definition, as `file:line name`. */
  sites: string[];
}

/** The Ruby method a spelling ports, `hidden` when no definition of it is public. */
export interface RubyName {
  name: string;
  hidden: boolean;
  /** Every definition reopens a core class. */
  core: boolean;
}

/** The core classes a gem reopens with functions of `this`, which no class seats: an app calls them. */
const CORE_CLASSES: ReadonlySet<string> = new Set([
  ...["BasicObject", "Object", "Kernel", "Module", "Class", "Method", "UnboundMethod", "Proc"],
  ...["Comparable", "Enumerable", "Array", "Hash", "Range", "String", "Symbol", "Regexp"],
  ...["Numeric", "Integer", "Float", "Rational", "Complex", "NilClass", "TrueClass", "FalseClass"],
  ...["Time", "Date", "DateTime", "IO", "File", "Pathname", "Exception", "Thread"],
]);

/** Every method of `ruby`, with the TS file its Ruby file is ported to. */
function rubyMethods(
  ruby: PackageInfo,
  pkg: string,
): { file: string; name: string; isPublic: boolean; core: boolean }[] {
  const owners = [...Object.entries(ruby.classes), ...Object.entries(ruby.modules)];
  return owners.flatMap(([fqn, owner]) =>
    [...owner.instanceMethods, ...owner.classMethods].map((m) => ({
      file: rubyFileToTs(m.file ?? owner.file ?? "", pkg),
      name: m.name,
      isPublic: m.visibility === "public",
      core: CORE_CLASSES.has(fqn.split("::")[0]),
    })),
  );
}

/** TS spelling → the Ruby method of the file's counterpart it ports, per TS file. */
export function rubyNamesByTsFile(
  ruby: PackageInfo,
  pkg: string,
): Map<string, Map<string, RubyName>> {
  const out = new Map<string, Map<string, RubyName>>();
  for (const { file, name, isPublic, core } of rubyMethods(ruby, pkg)) {
    const names = out.get(file) ?? out.set(file, new Map()).get(file)!;
    for (const spelling of rubyMethodToTsIgnoringSkip(name) ?? []) {
      const held = names.get(spelling);
      const hidden = !isPublic && held?.hidden !== false;
      const allCore = core && held?.core !== false;
      names.set(spelling, { name: held?.name ?? name, hidden, core: allCore });
    }
  }
  return out;
}

export interface PortedFunction {
  name: string;
  line: number;
  exported: boolean;
  /** It declares a `this` parameter, as a mixin's function does. */
  takesThis: boolean;
}

interface Import {
  specifier: string;
  /** The name imported, `*` for a namespace. */
  imported: string;
  local: string;
}

/** What one source file declares, imports and names as a value. */
export interface FileFacts {
  functions: PortedFunction[];
  imports: Import[];
  /** `export { a as b } from "x"` and `export * from "x"` (`*`). */
  reExports: Import[];
  /** Names used as values, outside a same-named function's own body. */
  values: Set<string>;
  /** `ns.member` reads, as `ns.member`. */
  members: Set<string>;
  /** The names those reads start from. */
  roots: Set<string>;
}

const isTypeOnly = (node: { isTypeOnly?: boolean }): boolean => node.isTypeOnly === true;

export function factsOf(source: string, fileName = "x.ts"): FileFacts {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const facts: FileFacts = {
    functions: [],
    imports: [],
    reExports: [],
    values: new Set(),
    members: new Set(),
    roots: new Set(),
  };
  const exportedLater = new Set<string>();
  const add = (name: ts.Identifier, node: ts.Statement, fn: ts.Node) =>
    facts.functions.push({
      name: name.text,
      line: sf.getLineAndCharacterOfPosition(name.getStart(sf)).line + 1,
      exported: (ts.getCombinedModifierFlags(node as never) & ts.ModifierFlags.Export) !== 0,
      takesThis: (fn as ts.FunctionLikeDeclaration).parameters.some(
        (p) => p.name.getText(sf) === "this",
      ),
    });
  const bodies: string[] = [];
  const isFunction = (node: ts.Node | undefined): boolean =>
    node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));

  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isIdentifier(node)) {
      if (!bodies.includes(node.text)) facts.values.add(node.text);
      return;
    }
    if (ts.isPropertyAccessExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        if (bodies.includes(node.expression.text)) return;
        facts.roots.add(node.expression.text);
        facts.members.add(`${node.expression.text}.${node.name.text}`);
      } else visit(node.expression);
      return;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    const named = (node as { name?: ts.Node }).name;
    const topLevel = node.parent === sf;
    const variable =
      ts.isVariableDeclaration(node) &&
      node.parent.parent.parent === sf &&
      isFunction(node.initializer);
    const own =
      ((ts.isFunctionDeclaration(node) && topLevel) || variable) && named && ts.isIdentifier(named)
        ? named.text
        : null;
    if (own !== null) bodies.push(own);
    ts.forEachChild(node, (child) => {
      if (
        child === named &&
        !ts.isComputedPropertyName(child) &&
        !ts.isShorthandPropertyAssignment(node)
      )
        return ts.isIdentifier(child) ? undefined : visit(child);
      visit(child);
    });
    if (own !== null) bodies.pop();
  };

  for (const node of sf.statements) {
    if (ts.isImportDeclaration(node) && node.importClause && !isTypeOnly(node.importClause)) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text;
      const bindings = node.importClause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings))
        facts.imports.push({ specifier, imported: "*", local: bindings.name.text });
      else
        for (const e of bindings?.elements ?? [])
          if (!e.isTypeOnly)
            facts.imports.push({
              specifier,
              imported: (e.propertyName ?? e.name).text,
              local: e.name.text,
            });
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const specifier = node.moduleSpecifier && (node.moduleSpecifier as ts.StringLiteral).text;
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const e of node.exportClause.elements) {
          const imported = (e.propertyName ?? e.name).text;
          if (specifier) facts.reExports.push({ specifier, imported, local: e.name.text });
          else exportedLater.add(imported);
        }
      } else if (specifier && !node.exportClause)
        facts.reExports.push({ specifier, imported: "*", local: "*" });
      else if (specifier && node.exportClause) {
        const local = (node.exportClause as ts.NamespaceExport).name.text;
        facts.imports.push({ specifier, imported: "*", local });
        facts.values.add(local);
      }
    } else if (ts.isFunctionDeclaration(node) && node.name && node.body) add(node.name, node, node);
    else if (ts.isVariableStatement(node))
      for (const d of node.declarationList.declarations)
        if (ts.isIdentifier(d.name) && isFunction(d.initializer)) add(d.name, node, d.initializer!);
  }
  sf.statements.forEach(visit);
  for (const fn of facts.functions) fn.exported ||= exportedLater.has(fn.name);
  return facts;
}

/** Each name imported, `*` for a namespace, to the files that import it. */
export type Users = Map<string, { file: string; use: Import }[]>;

/**
 * The functions of `ported` nothing names as a value. `facts` holds every source
 * file by absolute path. An import from a file that declares no such function is
 * taken as one of the declaring file's, through a barrel or a package entry.
 */
export function unreferenced(
  file: string,
  ported: readonly PortedFunction[],
  facts: ReadonlyMap<string, FileFacts>,
  users: Users,
): PortedFunction[] {
  const declares = (at: string, name: string) =>
    facts.get(at)?.functions.some((fn) => fn.name === name) === true;
  const from = (user: string, specifier: string, name: string): boolean => {
    if (!specifier.startsWith(".")) return specifier.startsWith("@blazetrails/");
    const base = path.resolve(path.dirname(user), specifier).replace(/\.(?:m?js|ts)$/, "");
    const target = [`${base}.ts`, `${base}/index.ts`].find((f) => facts.has(f));
    return target === file || (target !== undefined && !declares(target, name));
  };
  return ported.filter((fn) => {
    const own = facts.get(file)!;
    if (own.values.has(fn.name) || own.roots.has(fn.name)) return false;
    if (!fn.exported) return true;
    return !(users.get(fn.name) ?? []).concat(users.get("*") ?? []).some(({ file: at, use }) => {
      if (at === file || !from(at, use.specifier, fn.name)) return false;
      const { values, members, roots } = facts.get(at)!;
      if (use.imported !== "*") return values.has(use.local) || roots.has(use.local);
      if (members.has(`${use.local}.${fn.name}`)) return true;
      const direct = path.resolve(path.dirname(at), use.specifier).replace(/\.m?js$/, ".ts");
      return (
        values.has(use.local) && (direct === file || reExports(facts.get(direct), direct, file))
      );
    });
  });
}

function reExports(barrel: FileFacts | undefined, at: string, file: string): boolean {
  return (barrel?.reExports ?? []).some(
    (r) => path.resolve(path.dirname(at), r.specifier).replace(/\.m?js$/, ".ts") === file,
  );
}

type Member = { key: string; name: string; line: number | undefined };

/** `file:line Class#name` of a member of the class keyed `<package>:<file>:<Class>`. */
const site =
  (seat: string) =>
  ({ key, name, line }: Member): string => {
    const [pkg, ...rest] = key.split(":");
    return `${pkg}/${rest.slice(0, -1).join(":")}:${line ?? "?"} ${rest.at(-1)}${seat}${name}`;
  };

/**
 * Each pair of classes that define one Ruby method under two spellings. A
 * spelling another Ruby method of the pair's files has first claim to (`empty`
 * beside `empty?`) is that method's port, not a second spelling. A class whose
 * spelling an ancestor defines too overrides that one, whatever else the ancestor has
 * (`Hash#key` beside `Hash#isKey`).
 */
export function dualSpellings(
  packages: Readonly<Record<string, PackageInfo>>,
  pkg: string,
  rubyNames: ReadonlyMap<string, ReadonlySet<string>>,
): Finding[] {
  const own = packages[pkg];
  const entity = (at: string, key: string): ClassInfo | undefined =>
    packages[at]?.classes[key] ?? packages[at]?.modules[key];
  const parentsOf = (at: string, info: ClassInfo): [string, string][] => {
    const edge = (name: string, file: string | undefined): [string, string][] => {
      if (file === undefined) return [];
      if (!file.startsWith(PKG_DECL_PREFIX)) return [[at, `${file}:${name}`]];
      const [, other, ...rest] = file.split(":");
      return [[other, `${rest.join(":")}:${name}`]];
    };
    return [
      ...(info.superclass ? edge(info.superclass, info.superclassFile) : []),
      ...info.extends.flatMap((name) => edge(name, info.extendsFiles?.[name])),
    ];
  };
  const out: Finding[] = [];
  for (const [key, info] of Object.entries(own.classes)) {
    if (info.reExportedFrom || info.isInterface) continue;
    const queue: [string, string][] = [[pkg, key]];
    const seen = new Set<string>();
    const defined: Record<string, Member[]> = { "#": [], ".": [] };
    const files: string[] = [];
    while (queue.length > 0) {
      const [at, k] = queue.shift()!;
      const ancestor = entity(at, k);
      if (ancestor === undefined || seen.has(`${at}:${k}`)) continue;
      seen.add(`${at}:${k}`);
      files.push(`${at}:${ancestor.file}`);
      queue.push(...parentsOf(at, ancestor));
      for (const [seat, members] of [
        ["#", ancestor.instanceMethods],
        [".", ancestor.classMethods],
      ] as const)
        for (const m of members)
          if (m.declaredIn === undefined && m.bodyless !== true)
            defined[seat].push({ key: `${at}:${k}`, name: m.name, line: m.line });
    }
    const ruby = new Set(files.flatMap((f) => [...(rubyNames.get(f) ?? [])]));
    const claimed = new Map<string, Set<string>>();
    for (const name of ruby) {
      const spelling = first(name);
      if (spelling !== undefined)
        (claimed.get(spelling) ?? claimed.set(spelling, new Set()).get(spelling)!).add(name);
    }
    for (const [seat, members] of Object.entries(defined))
      for (const rubyName of ruby) {
        const spellings = rubyMethodToTsIgnoringSkip(rubyName) ?? [];
        if (spellings.length < 2) continue;
        const hits = members.filter(
          (m) =>
            spellings.includes(m.name) &&
            (!m.name.startsWith("_") || rubyName.startsWith("_")) &&
            [...(claimed.get(m.name) ?? [])].every((other) => other === rubyName),
        );
        const mine = hits.filter((m) => m.key === `${pkg}:${key}`);
        const inherited = hits.filter((m) => m.key !== `${pkg}:${key}`);
        const overrides = mine.some((m) => inherited.some((o) => o.name === m.name));
        if (mine.length === 0 || inherited.length === 0 || overrides) continue;
        const sites = [...mine, inherited[0]].map(site(seat));
        out.push({ package: pkg, shape: "dualSpelling", rubyName, sites });
      }
  }
  return out;
}

/** Each Ruby method of `pkg` that classes with no inheritance between them spell two ways. */
export function unrelatedSpellings(
  ts: PackageInfo,
  ruby: ReadonlySet<string>,
  pkg: string,
): string[] {
  const sites = new Map<string, string[]>();
  for (const [key, info] of Object.entries(ts.classes)) {
    if (info.reExportedFrom || info.isInterface) continue;
    for (const m of info.instanceMethods)
      if (m.declaredIn === undefined && m.bodyless !== true) {
        const at = site("#")({ key: `${pkg}:${key}`, name: m.name, line: m.line });
        (sites.get(m.name) ?? sites.set(m.name, []).get(m.name)!).push(at);
      }
  }
  return [...ruby].flatMap((name) => {
    const used = (rubyMethodToTsIgnoringSkip(name) ?? []).filter(
      (n) =>
        !n.startsWith("_") && sites.has(n) && ![...ruby].some((o) => o !== name && first(o) === n),
    );
    return used.length < 2 ? [] : [`${name}: ${used.flatMap((n) => sites.get(n)!).join(", ")}`];
  });
}

const first = (name: string): string | undefined => rubyMethodToTsIgnoringSkip(name)?.[0];

const SKIPPED_DIRS = new Set(["node_modules", "dist", "test", "dx-tests", "virtualized-dx-tests"]);

/** Every source file under the package trees, tests and declaration files aside. */
async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const at = path.join(dir, e.name);
    if (e.isDirectory() && !SKIPPED_DIRS.has(e.name)) out.push(...(await sourceFiles(at)));
    else if (e.isFile() && /(?<!\.d|\.test)\.ts$/.test(e.name)) out.push(at);
  }
  return out;
}

/** The findings of `packages`, over the source of every package. */
export async function deadPorts(
  packages: readonly string[],
  { ts, ruby }: { ts: ApiManifest; ruby: ApiManifest },
): Promise<Finding[]> {
  const trees = PACKAGE_TREES.map((tree) => sourceFiles(path.join(ROOT_DIR, tree)));
  const files = (await Promise.all(trees)).flat();
  const facts = new Map<string, FileFacts>();
  const users: Users = new Map();
  for (const file of files) {
    const read = factsOf(await readFile(file, "utf8"), file);
    facts.set(file, read);
    for (const use of read.imports)
      (users.get(use.imported) ?? users.set(use.imported, []).get(use.imported)!).push({
        file,
        use,
      });
  }
  const named = new Map<string, Map<string, RubyName>>();
  const rubyNames = new Map<string, Set<string>>();
  for (const [pkg, info] of Object.entries(ruby.packages)) {
    for (const [file, names] of rubyNamesByTsFile(info, pkg)) named.set(`${pkg}:${file}`, names);
    for (const { file, name } of rubyMethods(info, pkg))
      (
        rubyNames.get(`${pkg}:${file}`) ??
        rubyNames.set(`${pkg}:${file}`, new Set()).get(`${pkg}:${file}`)!
      ).add(name);
  }
  const out: Finding[] = [];
  for (const pkg of packages) {
    if (!ruby.packages[pkg] || !ts.packages[pkg]) continue;
    for (const [key, names] of named) {
      if (!key.startsWith(`${pkg}:`)) continue;
      const file = path.join(packageSrcDir(pkg), key.slice(pkg.length + 1));
      const ported = (facts.get(file)?.functions ?? []).filter((fn) => {
        const method = names.get(fn.name);
        if (method === undefined) return false;
        return !fn.exported || method.hidden || (fn.takesThis && !method.core);
      });
      for (const fn of unreferenced(file, ported, facts, users))
        out.push({
          package: pkg,
          shape: fn.exported ? "uncalled" : "unwired",
          rubyName: names.get(fn.name)!.name,
          sites: [`${path.relative(ROOT_DIR, file)}:${fn.line} ${fn.name}`],
        });
    }
    out.push(...dualSpellings(ts.packages, pkg, rubyNames));
  }
  return out;
}

/** Each package's count per shape, a shape it has none of left out. */
export function countsOf(findings: readonly Finding[]): Record<string, Partial<Counts>> {
  const out: Record<string, Partial<Counts>> = {};
  for (const { package: pkg, shape } of findings) {
    const counts = (out[pkg] ??= {});
    counts[shape] = (counts[shape] ?? 0) + 1;
  }
  return out;
}

const ofShape = (counts: Record<string, Partial<Counts>>, shape: Shape): Record<string, number> =>
  Object.fromEntries(
    Object.entries(counts).flatMap(([pkg, c]) => (c[shape] === undefined ? [] : [[pkg, c[shape]]])),
  );

export async function main(argv: string[]): Promise<number> {
  const scope = scopeOf(argv);
  for (const name of ["ts-api.json", "rails-api.json"]) {
    const artifact = path.join(OUTPUT_DIR, name);
    const unreadable = await unreadableArtifactMessage("dead-port gate", artifact, process.env);
    if (unreadable !== null) {
      console.error(unreadable);
      return 1;
    }
  }
  const manifests = await loadManifests();
  const packages = scope === null ? Object.keys(manifests.ts.packages) : [scope];
  const findings = await deadPorts(packages, manifests);
  const rowsOf = (pkg: string, shape: Shape) =>
    findings
      .filter((f) => f.package === pkg && f.shape === shape)
      .map((f) => `      ${f.sites.join(" <> ")} (${f.rubyName})`);
  const current = countsOf(findings);
  if (argv.includes("--report")) {
    for (const pkg of packages) {
      for (const shape of SHAPES)
        for (const row of rowsOf(pkg, shape)) console.log(`${pkg} ${shape}\n${row}`);
      const { classes = {}, modules = {} } = manifests.ruby.packages[pkg] ?? {};
      const names = [...Object.values(classes), ...Object.values(modules)].flatMap((o) =>
        o.instanceMethods.map((m) => m.name),
      );
      for (const row of unrelatedSpellings(manifests.ts.packages[pkg], new Set(names), pkg))
        console.log(`${pkg} advisory\n      ${row}`);
    }
    return 0;
  }
  const committed = await readPackageMarks<Partial<Counts>>(MARK_GATE, parityConfig);
  const marks = scopedMarks(committed, scope);
  const next: Record<string, Partial<Counts>> = {};
  let failed = false;
  for (const shape of SHAPES) {
    const [held, now] = [ofShape(marks, shape), ofShape(current, shape)];
    for (const g of exceedances(held, now)) {
      failed = true;
      console.error(
        `dead-port gate: ${g.package} ${shape} GREW: mark ${g.mark} → current ${g.current}`,
      );
      for (const row of rowsOf(g.package, shape)) console.error(row);
    }
    // A scoped manifest holds no other package, so an ancestor there is not measured.
    if (scope === null && !argv.includes("--tighten"))
      for (const v of staleMarks(held, now)) {
        failed = true;
        console.error(
          `dead-port gate: ${v.package} ${shape} mark ${v.mark} is above the current ${v.current}; ` +
            "narrow it with `pnpm parity:api:dead:tighten`",
        );
      }
    for (const [pkg, n] of Object.entries(tightened(held, now))) (next[pkg] ??= {})[shape] = n;
  }
  if (failed) {
    console.error(
      "Wire the body to its class under the Rails spelling, or delete it; never raise the mark.",
    );
    return 1;
  }
  if (argv.includes("--tighten"))
    await writePackageMarks(MARK_GATE, next, parityConfig, Object.keys(marks));
  console.log(`dead-port gate: ${findings.length} dead port(s), at the mark.`);
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]))
  process.exitCode = await main(process.argv.slice(2));
