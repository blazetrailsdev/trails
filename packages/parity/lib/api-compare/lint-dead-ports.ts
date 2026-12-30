#!/usr/bin/env -S pnpm exec tsx
/**
 * The dead-port ratchet (RFC 0423): a ported body no caller reaches, in four shapes:
 *
 *   - `uncalled`: an exported function under a Rails name of the file's Ruby
 *     counterpart that nothing in any package's source names, tests aside
 *     (`connectionLease(pool)`, trails#5343). Only one Ruby makes private, or one
 *     that takes `this` and reopens no core class: an app calls any other.
 *   - `unwired`: the same, not exported either (`validateIndexLengthBang`, trails#6315).
 *   - `unreadPrivate`: a class or module member under the name of a method Ruby makes
 *     private that no package's source reads as a property off any receiver, spells
 *     in a string, builds in a template or a `+`, or assigns where it is a setter, and
 *     that no `.tt` or `.tse` names, nor its own file bare where it is a module's. A
 *     method the Ruby runtime calls itself is reached ({@link RUNTIME_CALLED}).
 *   - `dualSpelling`: a class spells a Ruby method unlike itself or an ancestor
 *     (`indexNameExists` under `isIndexNameExists`, trails#5752).
 *
 * A reference is a use as a value: no import, re-export, `typeof` type or recursion.
 * Counts are held to each package's dead-port-mark.json, only-shrink: `--tighten`
 * writes it DOWN. `--report` prints each finding, and as advisory each exported
 * function without `this` an app may call that nothing here names, and each method unrelated
 * classes spell two ways.
 */
import { readFile } from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import ts from "typescript-5";
import type { ApiManifest, ClassInfo, PackageInfo } from "@blazetrails/parity/types";
import { PKG_DECL_PREFIX } from "@blazetrails/parity/types";
import { rubyFileToTs, rubyMethodToTsIgnoringSkip } from "../conventions.js";
import { parityConfig } from "../root.js";
import { scopedOutputDir } from "../comparison.js";
import { isCountsOver, readPackageMarks, writePackageMarks } from "./baseline-json.js";
import { OUTPUT_DIR, PACKAGE_TREES, ROOT_DIR, packageRootDir, packageSrcDir } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { exceedances, staleMarks, tightened } from "./lint-ambiguous-parents.js";
import { loadManifests } from "./manifests.js";
import { scopeOf, scopedMarks, scopesOf } from "./scope.js";
import { COMPARED_TS_FILES, walkTsFiles } from "./ts-file-walk.js";
import { pool } from "../pool.js";
import { fileHash, hashParts, readShared, sharedCacheDir, writeShared } from "../shared-cache.js";

export const description = "gate the dead-port ratchet: ported bodies no caller reaches";

export const MARK_GATE = "dead-port";

export const SHAPES = ["uncalled", "unwired", "unreadPrivate", "dualSpelling"] as const;
export type Shape = (typeof SHAPES)[number];
export type Counts = Record<Shape, number>;

export interface Finding {
  package: string;
  shape: Shape | "advisory";
  rubyName: string;
  sites: string[];
}

/** The Ruby method a spelling ports, `hidden` when no definition of it is public. */
export interface RubyName {
  name: string;
  hidden: boolean;
  core: boolean;
}

const entry = <V>(map: Map<string, V>, key: string, make: () => V): V =>
  map.get(key) ?? map.set(key, make()).get(key)!;

/** The core classes a gem reopens with functions of `this`, which no class seats: an app calls them. */
const CORE_CLASSES: ReadonlySet<string> = new Set([
  ...["BasicObject", "Object", "Kernel", "Module", "Class", "Method", "UnboundMethod", "Proc"],
  ...["Comparable", "Enumerable", "Array", "Hash", "Range", "String", "Symbol", "Regexp"],
  ...["Numeric", "Integer", "Float", "Rational", "Complex", "NilClass", "TrueClass", "FalseClass"],
  ...["Time", "Date", "DateTime", "IO", "File", "Pathname", "Exception", "Thread"],
]);

/**
 * The hooks and conversions Ruby calls itself, private or not, by the spelling
 * `@blazetrails/ruby-compat` or JS calls in its place. No source need read one, and a
 * repository that installs ruby-compat does not scan the reader it has. The conversions
 * are those of `conv_method_names` (`vendor/ruby/v3.3.11/object.c:3059`), `to_path` and
 * `coerce`, less `to_proc`, which nothing calls. Ruby also calls ordinary names
 * (`size`, `close`, `message`): those are left out, as a dead port may hold one.
 *
 * Not `HOOK_DEFINITION_NAMES`, which has no `initialize_copy` family and holds
 * `included`, `extended` and `inherited`: those port as symbol-keyed members, and
 * nothing calls one of the plain name.
 */
const RUNTIME_CALLED: ReadonlySet<string> = new Set([
  ...["methodMissing", "respondToMissing", "isRespondTo"],
  ...["initializeCopy", "initializeDup", "initializeClone"],
  ...["marshalDump", "marshalLoad", "_dump", "_load"],
  ...["appendFeatures", "prependFeatures", "constMissing"],
  ...["toInt", "toAry", "toString", "toSym", "toHash", "toIo", "toA", "toI", "toF", "toR"],
  ...["toPath", "coerce"],
]);

/** An `_` is also trails' prefix for a private name: `_load` is a hook only as Ruby's `_load`. */
const isRuntimeCalled = (name: string, ruby: string): boolean =>
  RUNTIME_CALLED.has(name) && (!name.startsWith("_") || name === ruby);

function rubyMethods(ruby: PackageInfo, pkg: string) {
  const owners = [...Object.entries(ruby.classes), ...Object.entries(ruby.modules)];
  return owners.flatMap(([fqn, owner]) =>
    [...owner.instanceMethods, ...owner.classMethods].map((m) => ({
      file: rubyFileToTs(m.file ?? owner.file ?? "", pkg),
      name: m.name,
      isPublic: (m.docVisibility ?? m.visibility) === "public",
      core: CORE_CLASSES.has(fqn.split("::")[0]),
    })),
  );
}

/** TS spelling → the Ruby method of the file's counterpart it ports, per TS file. */
export function rubyNamesByTsFile(ruby: PackageInfo, pkg: string) {
  const out = new Map<string, Map<string, RubyName>>();
  for (const { file, name, isPublic, core } of rubyMethods(ruby, pkg)) {
    const names = entry(out, file, () => new Map());
    for (const spelling of rubyMethodToTsIgnoringSkip(name) ?? []) {
      const held = names.get(spelling);
      const hidden = !isPublic && held?.hidden !== false;
      const allCore = core && held?.core !== false;
      names.set(spelling, { name: held?.name ?? name, hidden, core: allCore });
    }
  }
  return out;
}

export type PortedFunction = { name: string; line: number; exported: boolean; takesThis: boolean };

type Import = Record<"specifier" | "imported" | "local", string>;

type Scope = ts.Node & { locals?: ReadonlyMap<string, unknown> };
const { bindSourceFile } = ts as unknown as { bindSourceFile(sf: ts.SourceFile, o: object): void };

/** Whether `id` names a parameter or local of an enclosing scope, or the function it is in. */
function isLocal(id: ts.Identifier): boolean {
  for (let at: Scope = id.parent; !ts.isSourceFile(at); at = at.parent) {
    if (at.locals?.has(id.text)) return true;
    if (!ts.isFunctionDeclaration(at) && !ts.isVariableDeclaration(at)) continue;
    if (at.name?.getText() === id.text) return true;
  }
  return false;
}

/**
 * How `sf` reaches a member: `reads`, the names it reads off a receiver, a member's
 * read of itself off `this` or `super` aside; `writes`, those it only assigns;
 * `strings`, its string literals, a Symbol's colon dropped; `bare`, what it names with
 * no receiver, a function's own body aside; `computed`, a pattern per template or `+`
 * that spells a name; and `setters`, the `set` accessors it declares.
 */
function memberReads(sf: ts.SourceFile) {
  const [reads, writes, strings] = [new Set<string>(), new Set<string>(), new Set<string>()];
  const [bare, setters] = [new Set<string>(), new Set<string>()];
  const computed: string[] = [];
  const textOf = (name: ts.Node): string => (ts.isIdentifier(name) ? name.text : name.getText(sf));
  const compute = (texts: readonly string[]): void => {
    const pattern = texts.map((text) => text.replace(/[^\w$]/g, "\\$&")).join(".*");
    if (/^[\w$]{3,}$/.test(texts.join(""))) computed.push(`^${pattern}$`);
  };
  const isPlus = (node: ts.Node): node is ts.BinaryExpression =>
    ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken;
  const terms = (node: ts.Expression): string[] =>
    isPlus(node)
      ? [...terms(node.left), ...terms(node.right)]
      : [ts.isStringLiteralLike(node) ? node.text : ""];
  const visit = (node: ts.Node, member: string | undefined): void => {
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isSetAccessorDeclaration(node)) setters.add(textOf(node.name));
    if (ts.isPropertyAccessExpression(node)) {
      const own = [ts.SyntaxKind.ThisKeyword, ts.SyntaxKind.SuperKeyword];
      const recursion = node.name.text === member && own.includes(node.expression.kind);
      const { parent } = node;
      const written =
        ts.isBinaryExpression(parent) &&
        parent.left === node &&
        parent.operatorToken.kind === ts.SyntaxKind.EqualsToken;
      if (!recursion) (written ? writes : reads).add(node.name.text.replace(/^#/, ""));
    } else if (ts.isIdentifier(node)) {
      const declares = (node.parent as { name?: ts.Node }).name === node;
      if (!declares && node.text !== member) bare.add(node.text);
    } else if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      reads.add(textOf(node.propertyName ?? node.name));
    } else if (ts.isStringLiteralLike(node)) strings.add(node.text.replace(/^:/, ""));
    else if (ts.isTemplateExpression(node))
      compute([node.head.text, ...node.templateSpans.map((span) => span.literal.text)]);
    else if (isPlus(node) && !isPlus(node.parent)) compute(terms(node));
    const value =
      ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node) ? node.initializer : node;
    const isBody = value !== undefined && ts.isFunctionLike(value);
    const own = isBody ? (node as ts.NamedDeclaration).name : undefined;
    const name = own ? textOf(own) : member;
    ts.forEachChild(node, (child) => visit(child, name));
  };
  visit(sf, undefined);
  return { reads, writes, strings, bare, computed, setters };
}

export type FileFacts = ReturnType<typeof factsOf>;

/** Whether anything reaches a member of either name, or assigns it where it is a setter. */
export type Reach = (name: string, ruby: string, isSetter: boolean) => boolean;

/** What the files of `facts` and the embedded tags of `templates` reach. */
export function memberReach(facts: Iterable<FileFacts>, templates: readonly string[] = []): Reach {
  const all = [...facts];
  const strings = new Set(all.flatMap((file) => [...file.strings]));
  const names = new Set([...strings, ...all.flatMap((file) => [...file.reads])]);
  for (const text of templates)
    for (const [tag] of text.matchAll(/<%[^]*?%>/g))
      for (const [name] of tag.matchAll(/[A-Za-z_$][\w$]*/g)) names.add(name);
  const writes = new Set(all.flatMap((file) => [...file.writes]));
  const patterns = new Set(all.flatMap((file) => file.computed));
  const computed = [...patterns].map((pattern) => new RegExp(pattern));
  return (name, ruby, isSetter) =>
    names.has(name) ||
    strings.has(ruby) ||
    (isSetter && writes.has(name)) ||
    computed.some((pattern) => pattern.test(name));
}

/**
 * The members of `info` in `pkg` under a name Ruby makes private that nothing reaches,
 * one its own file declares as a function aside, a module's that its file names bare,
 * or one of {@link RUNTIME_CALLED}.
 */
export function unreadPrivates(
  info: PackageInfo,
  pkg: string,
  namesOf: (file: string) => ReadonlyMap<string, RubyName> | undefined,
  factsOfFile: (file: string) => FileFacts | undefined,
  reached: Reach,
): Finding[] {
  return [info.classes, info.modules].flatMap((owners) =>
    Object.entries(owners).flatMap(([key, owner]) => {
      if (owner.reExportedFrom || owner.isInterface) return [];
      const names = namesOf(owner.file ?? "");
      const own = factsOfFile(owner.file ?? "");
      const bare = new Set([
        ...(owners === info.modules ? (own?.bare ?? []) : []),
        ...(own?.functions ?? []).map((f) => f.name),
      ]);
      const seats = [
        ["#", owner.instanceMethods],
        [".", owner.classMethods],
      ] as const;
      return seats.flatMap(([seat, members]) =>
        members.flatMap((m): Finding[] => {
          const ruby = names?.get(m.name);
          if (!ruby?.hidden || m.name === "constructor" || bare.has(m.name)) return [];
          if (isRuntimeCalled(m.name, ruby.name)) return [];
          if (m.bodyless || m.declaredIn !== undefined) return [];
          if (reached(m.name, ruby.name, own?.setters.has(m.name) ?? false)) return [];
          const at = site(seat)({ key: `${pkg}:${key}`, name: m.name, line: m.line });
          return [{ package: pkg, shape: "unreadPrivate", rubyName: ruby.name, sites: [at] }];
        }),
      );
    }),
  );
}

export function factsOf(source: string, fileName = "x.ts") {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  bindSourceFile(sf, {});
  const facts = {
    functions: [] as PortedFunction[],
    imports: [] as Import[],
    /** The specifier of each `export … from`. */
    reExports: [] as string[],
    /** Names used as values, outside a same-named function's own body. */
    values: new Set<string>(),
    members: new Set<string>(),
    roots: new Set<string>(),
    ...memberReads(sf),
  };
  const exportedLater = new Set<string>();
  const add = (name: ts.Identifier, node: ts.Statement, fn: ts.FunctionLikeDeclaration) =>
    facts.functions.push({
      name: name.text,
      line: sf.getLineAndCharacterOfPosition(name.getStart(sf)).line + 1,
      exported: (ts.getCombinedModifierFlags(node as never) & ts.ModifierFlags.Export) !== 0,
      takesThis: fn.parameters.some((p) => p.name.getText(sf) === "this"),
    });
  const isFunction = (node?: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression =>
    node !== undefined && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));

  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) return;
    if (ts.isIdentifier(node)) {
      if (!isLocal(node)) facts.values.add(node.text);
      return;
    }
    if (ts.isPropertyAccessExpression(node)) {
      if (ts.isIdentifier(node.expression)) {
        if (isLocal(node.expression)) return;
        facts.roots.add(node.expression.text);
        facts.members.add(`${node.expression.text}.${node.name.text}`);
      } else visit(node.expression);
      return;
    }
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    const named = (node as { name?: ts.Node }).name;
    const isName = named && ts.isIdentifier(named) && !ts.isShorthandPropertyAssignment(node);
    const key = ts.isBindingElement(node) ? node.propertyName : undefined;
    ts.forEachChild(node, (child) => {
      if (child === key && ts.isIdentifier(child)) return;
      if (child !== named || !isName) visit(child);
    });
  };

  for (const node of sf.statements) {
    if (ts.isImportDeclaration(node) && node.importClause && !node.importClause.isTypeOnly) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text;
      const bindings = node.importClause.namedBindings;
      if (bindings && ts.isNamespaceImport(bindings))
        facts.imports.push({ specifier, imported: "*", local: bindings.name.text });
      else
        for (const e of bindings?.elements ?? [])
          if (!e.isTypeOnly) {
            const imported = (e.propertyName ?? e.name).text;
            facts.imports.push({ specifier, imported, local: e.name.text });
          }
    } else if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const specifier = (node.moduleSpecifier as ts.StringLiteral | undefined)?.text;
      const clause = node.exportClause;
      if (specifier !== undefined) facts.reExports.push(specifier);
      if (specifier !== undefined && clause && ts.isNamespaceExport(clause)) {
        facts.imports.push({ specifier, imported: "*", local: clause.name.text });
        facts.values.add(clause.name.text);
      } else if (specifier === undefined && clause && ts.isNamedExports(clause))
        for (const e of clause.elements) exportedLater.add((e.propertyName ?? e.name).text);
    } else if (ts.isFunctionDeclaration(node) && node.name && node.body) add(node.name, node, node);
    else if (ts.isVariableStatement(node))
      for (const d of node.declarationList.declarations)
        if (ts.isIdentifier(d.name) && isFunction(d.initializer)) add(d.name, node, d.initializer);
  }
  sf.statements.forEach(visit);
  for (const fn of facts.functions) fn.exported ||= exportedLater.has(fn.name);
  return facts;
}

const SET_FIELDS = [
  ...(["values", "members", "roots"] as const),
  ...(["reads", "writes", "strings", "bare", "setters"] as const),
];

/**
 * The facts of each file of one run, parsed once per content. `held` is what earlier runs
 * left for the same gate source, in any worktree; {@link save} replaces it with this
 * tree's, when a file had to be parsed.
 */
export class FactsStore {
  parsed = 0;
  private readonly byFile = new Map<string, Promise<FileFacts>>();
  private readonly current = new Map<string, FileFacts>();

  private constructor(
    private readonly cache: { dir: string; key: string } | null,
    private readonly held: Record<string, FileFacts>,
  ) {}

  /** With no `cacheDir` nothing is read or saved. */
  static async open(cacheDir: string | null): Promise<FactsStore> {
    const source = await fileHash(fileURLToPath(import.meta.url));
    if (cacheDir === null || source === null) return new FactsStore(null, {});
    const cache = {
      dir: path.join(cacheDir, "dead-ports"),
      key: hashParts([source, ts.version]),
    };
    const body = await readShared(cache.dir, "facts", cache.key);
    return new FactsStore(cache, body === null ? {} : JSON.parse(body));
  }

  of(file: string): Promise<FileFacts> {
    let facts = this.byFile.get(file);
    if (facts === undefined) this.byFile.set(file, (facts = this.read(file)));
    return facts;
  }

  private async read(file: string): Promise<FileFacts> {
    const source = await readFile(file, "utf8");
    const hash = hashParts([source]);
    let facts = this.current.get(hash);
    if (facts === undefined) {
      if (Object.hasOwn(this.held, hash)) facts = revived(this.held[hash]);
      else {
        facts = factsOf(source, file);
        this.parsed++;
      }
      this.current.set(hash, facts);
    }
    return facts;
  }

  async save(): Promise<void> {
    if (this.cache === null || this.parsed === 0) return;
    const body = JSON.stringify(Object.fromEntries(this.current), (_key, value: unknown) =>
      value instanceof Set ? [...value] : value,
    );
    await writeShared(this.cache.dir, "facts", this.cache.key, body, path.basename(ROOT_DIR));
  }
}

function revived(facts: FileFacts): FileFacts {
  const sets = SET_FIELDS.map((field) => [field, new Set(facts[field])]);
  return { ...facts, ...Object.fromEntries(sets) };
}

export type Users = Map<string, { file: string; use: Import }[]>;

/**
 * The functions of `ported` nothing names as a value. An import from a file that
 * declares no such function is taken as `file`'s, through a barrel or package entry.
 */
export function unreferenced(
  file: string,
  ported: readonly PortedFunction[],
  facts: ReadonlyMap<string, FileFacts>,
  users: Users,
): PortedFunction[] {
  const from = (user: string, specifier: string, name: string): boolean => {
    if (!specifier.startsWith(".")) {
      const [scope, dir] = specifier.split("/");
      return scope === "@blazetrails" && file.includes(`/packages/${dir}/`);
    }
    const base = path.resolve(path.dirname(user), specifier).replace(/\.(?:m?js|ts)$/, "");
    const target = [`${base}.ts`, `${base}/index.ts`].find((f) => facts.has(f));
    if (target === undefined || target === file) return target === file;
    return !facts.get(target)!.functions.some((fn) => fn.name === name);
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
    (r) => path.resolve(path.dirname(at), r).replace(/\.m?js$/, ".ts") === file,
  );
}

/** `from`: the file of the module it is included from. */
type Member = { key: string; name: string; line?: number; from?: string; arity: number | null };

/** `file:line Class#name` of a member of the class keyed `<package>:<file>:<Class>`. */
const site =
  (seat: string) =>
  ({ key, name, line, from }: Omit<Member, "arity">): string => {
    const [pkg, ...rest] = key.split(":");
    return `${pkg}/${from ?? rest.slice(0, -1).join(":")}:${line ?? "?"} ${rest.at(-1)}${seat}${name}`;
  };

/**
 * Each Ruby method a class spells unlike itself or an ancestor. A
 * spelling another Ruby method of the pair's files has first claim to (`empty`
 * beside `empty?`) is that method's port, not a second spelling. A class whose
 * spelling an ancestor defines too overrides that one, whatever else the ancestor has
 * (`Hash#key` beside `Hash#isKey`). In one class a field or getter beside a predicate
 * is Ruby's `@loaded` beside `loaded?`, and a method taking other arguments is
 * another method (`Logger#debug(message)` beside `debug?`).
 */
export function dualSpellings(
  packages: Readonly<Record<string, PackageInfo>>,
  pkg: string,
  rubyNames: ReadonlyMap<string, ReadonlySet<string>>,
): Finding[] {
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
  for (const [key, info] of Object.entries(packages[pkg].classes)) {
    if (info.reExportedFrom || info.isInterface) continue;
    const queue: [string, string][] = [[pkg, key]];
    const seen = new Set<string>();
    const defined: Record<string, Member[]> = { "#": [], ".": [] };
    const files = new Set<string>();
    while (queue.length > 0) {
      const [at, k] = queue.shift()!;
      const ancestor = entity(at, k);
      if (ancestor === undefined || seen.has(`${at}:${k}`)) continue;
      seen.add(`${at}:${k}`);
      files.add(`${at}:${ancestor.file}`);
      queue.push(...parentsOf(at, ancestor));
      for (const [seat, members] of [
        ["#", ancestor.instanceMethods],
        [".", ancestor.classMethods],
      ] as const)
        for (const m of members)
          if (m.bodyless !== true) {
            const arity = m.admitsBoolean === undefined ? m.params.length : null;
            const { name, line, declaredIn: from } = m;
            defined[seat].push({ key: `${at}:${k}`, name, line, from, arity });
            if (from !== undefined) files.add(`${at}:${from}`);
          }
    }
    const ruby = new Set([...files].flatMap((f) => [...(rubyNames.get(f) ?? [])]));
    const claimed = new Map<string, Set<string>>();
    for (const name of ruby) {
      const spelling = first(name);
      if (spelling !== undefined) entry(claimed, spelling, () => new Set()).add(name);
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
        const [added] = mine.filter((m) => !inherited.some((o) => o.name === m.name));
        if (added === undefined) continue;
        const twin = mine.find((m) => m.name !== added.name && m.arity === added.arity);
        const isTwin = rubyName.endsWith("?") && added.arity !== null;
        const other = (isTwin && twin) || (mine.length === 1 ? inherited[0] : undefined);
        if (other === undefined) continue;
        const sites = [added, other].map(site(seat));
        out.push({ package: pkg, shape: "dualSpelling", rubyName, sites });
      }
  }
  return out;
}

/** Each Ruby method of `pkg` that classes with no inheritance between them spell two ways. */
export function unrelatedSpellings(ts: PackageInfo, ruby: ReadonlySet<string>, pkg: string) {
  const sites = new Map<string, string[]>();
  for (const [key, info] of Object.entries(ts.classes)) {
    if (info.reExportedFrom || info.isInterface) continue;
    for (const { name, line, declaredIn, bodyless } of info.instanceMethods)
      if (declaredIn === undefined && bodyless !== true)
        entry(sites, name, () => []).push(site("#")({ key: `${pkg}:${key}`, name, line }));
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

const SOURCES = {
  skipDirs: new Set(["node_modules", "dist", "test", "dx-tests"]),
  skipDir: (name: string) => name.startsWith("tmp-"),
  includeFile: COMPARED_TS_FILES.includeFile,
};

/** Files open at once. */
const READS = 64;

/**
 * The facts of every source file under `roots`, and the text of every template. A test
 * builds an app in a package's `tmp-*` directory and removes it: that is no package source.
 */
export async function readSources(roots: readonly string[], store: FactsStore) {
  const embedded = { ...SOURCES, includeFile: (name: string) => /\.(?:tt|tse)$/.test(name) };
  const [files, templates] = await Promise.all(
    [SOURCES, embedded].map(async (population) =>
      (await Promise.all(roots.map((root) => walkTsFiles(root, population)))).flat(),
    ),
  );
  const facts = new Map<string, FileFacts | undefined>(files.map((file) => [file, undefined]));
  await pool([...facts.keys()], READS, async (file) => {
    facts.set(file, await store.of(file));
  });
  return {
    facts: facts as Map<string, FileFacts>,
    templates: await Promise.all(templates.map((file) => readFile(file, "utf8"))),
  };
}

/** The findings of `packages`, over the source of every package, the advisory ones on request. */
export async function deadPorts(
  packages: readonly string[],
  { ts, ruby }: { ts: ApiManifest; ruby: ApiManifest },
  advisory = false,
  store?: FactsStore,
): Promise<Finding[]> {
  const roots = PACKAGE_TREES.map((tree) => path.join(ROOT_DIR, tree));
  const outside = Object.keys(ts.packages).map(packageRootDir);
  roots.push(...outside.filter((dir) => !roots.some((root) => dir.startsWith(root + path.sep))));
  roots.push(...Object.keys(ts.packages).map((pkg) => path.join(packageSrcDir(pkg), "test")));
  const { facts, templates } = await readSources(
    [...new Set(roots)],
    store ?? (await FactsStore.open(null)),
  );
  const users: Users = new Map();
  for (const [file, { imports }] of facts)
    for (const use of imports) entry(users, use.imported, () => []).push({ file, use });
  const named = new Map<string, Map<string, RubyName>>();
  const rubyNames = new Map<string, Set<string>>();
  for (const [pkg, info] of Object.entries(ruby.packages)) {
    for (const [file, names] of rubyNamesByTsFile(info, pkg)) named.set(`${pkg}:${file}`, names);
    for (const { file, name } of rubyMethods(info, pkg))
      entry(rubyNames, `${pkg}:${file}`, () => new Set()).add(name);
    for (const { superclass, file } of Object.values(info.classes))
      if (superclass === "Hash")
        entry(rubyNames, `${pkg}:${rubyFileToTs(file ?? "", pkg)}`, () => new Set()).add("key");
  }
  const out: Finding[] = [];
  const reached = memberReach(facts.values(), templates);
  for (const pkg of packages) {
    if (!ruby.packages[pkg] || !ts.packages[pkg]) continue;
    for (const [key, names] of named) {
      if (!key.startsWith(`${pkg}:`)) continue;
      const file = path.join(packageSrcDir(pkg), key.slice(pkg.length + 1));
      const isGated = (fn: PortedFunction): boolean => {
        const method = names.get(fn.name)!;
        return !fn.exported || method.hidden || (fn.takesThis && !method.core);
      };
      const ported = (facts.get(file)?.functions ?? []).filter(
        (fn) => names.has(fn.name) && (isGated(fn) || (advisory && !fn.takesThis)),
      );
      for (const fn of unreferenced(file, ported, facts, users))
        out.push({
          package: pkg,
          shape: !isGated(fn) ? "advisory" : fn.exported ? "uncalled" : "unwired",
          rubyName: names.get(fn.name)!.name,
          sites: [`${path.relative(ROOT_DIR, file)}:${fn.line} ${fn.name}`],
        });
    }
    const namesOf = (file: string) => named.get(`${pkg}:${file}`);
    const factsOfFile = (file: string) => facts.get(path.join(packageSrcDir(pkg), file));
    out.push(...unreadPrivates(ts.packages[pkg], pkg, namesOf, factsOfFile, reached));
    out.push(...dualSpellings(ts.packages, pkg, rubyNames));
  }
  return out;
}

export function countsOf(findings: readonly Finding[]): Record<string, Partial<Counts>> {
  const out: Record<string, Partial<Counts>> = {};
  for (const { package: pkg, shape } of findings) {
    if (shape === "advisory") continue;
    const counts = (out[pkg] ??= {});
    counts[shape] = (counts[shape] ?? 0) + 1;
  }
  return out;
}

const ofShape = (counts: Record<string, Partial<Counts>>, shape: Shape): Record<string, number> =>
  Object.fromEntries(
    Object.entries(counts).flatMap(([pkg, c]) => (c[shape] === undefined ? [] : [[pkg, c[shape]]])),
  );

/**
 * Runs the gate. With several `--package`, each is judged on the manifests `parity comparison`
 * left it, over one parse of the source. A scoped manifest lacks ancestors in other
 * packages, so a mark is stale only whole.
 */
export async function main(argv: string[]): Promise<number> {
  const scopes = scopesOf(argv);
  const force = process.env.API_COMPARE_FORCE === "1";
  const cacheDir = force ? null : await sharedCacheDir(ROOT_DIR, process.env.PARITY_CACHE_DIR);
  const store = await FactsStore.open(cacheDir);
  let code = 0;
  if (scopes.length < 2) code = await judge(argv, scopeOf(argv), OUTPUT_DIR, store);
  for (const scope of scopes.length < 2 ? [] : scopes) {
    console.log(`--- ${scope} ---`);
    const dir = path.join(scopedOutputDir(scope), "api-compare");
    code = Math.max(code, await judge(argv, scope, dir, store));
  }
  await store.save();
  return code;
}

async function judge(
  argv: string[],
  scope: string | null,
  dir: string,
  store: FactsStore,
): Promise<number> {
  for (const name of ["ts-api.json", "rails-api.json"]) {
    const artifact = path.join(dir, name);
    const unreadable = await unreadableArtifactMessage("dead-port gate", artifact, process.env);
    if (unreadable !== null) {
      console.error(unreadable);
      return 1;
    }
  }
  const manifests = await loadManifests(dir);
  const packages = scope === null ? Object.keys(manifests.ts.packages) : [scope];
  const findings = await deadPorts(packages, manifests, argv.includes("--report"), store);
  const rowsOf = (pkg: string, shape: Finding["shape"]) =>
    findings
      .filter((f) => f.package === pkg && f.shape === shape)
      .map((f) => `      ${f.sites.join(" <> ")} (${f.rubyName})`);
  const current = countsOf(findings);
  if (argv.includes("--report")) {
    for (const pkg of packages) {
      for (const shape of [...SHAPES, "advisory"] as const)
        for (const row of rowsOf(pkg, shape)) console.log(`${pkg} ${shape}\n${row}`);
      const ruby = manifests.ruby.packages[pkg];
      const names = ruby ? rubyMethods(ruby, pkg).map((m) => m.name) : [];
      for (const row of unrelatedSpellings(manifests.ts.packages[pkg], new Set(names), pkg))
        console.log(`${pkg} advisory\n      ${row}`);
    }
    return 0;
  }
  const committed = await readPackageMarks(MARK_GATE, isCountsOver(SHAPES), parityConfig);
  const marks = scopedMarks(committed, scope);
  const next: Record<string, Partial<Counts>> = {};
  let failed = false;
  const fail = (message: string) => {
    failed = true;
    console.error(`dead-port gate: ${message}`);
  };
  for (const shape of SHAPES) {
    const [held, now] = [ofShape(marks, shape), ofShape(current, shape)];
    for (const g of exceedances(held, now)) {
      fail(`${g.package} ${shape} GREW: mark ${g.mark} → current ${g.current}`);
      for (const row of rowsOf(g.package, shape)) console.error(row);
    }
    if (scope === null && !argv.includes("--tighten"))
      for (const v of staleMarks(held, now))
        fail(
          `${v.package} ${shape} mark ${v.mark} is above ${v.current}; run parity:api:dead:tighten`,
        );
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
