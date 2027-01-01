import { readCalls, requireManifest, runRuby } from "./app-compare.js";
import { plain } from "./conventions.js";
import { compareGems, gemItems, parseLockfile, type GemResult, type LockedGem } from "./deps.js";
import { cacheFile } from "./extract-cache.js";
import { isSurfaceDisabled, levelOf, type Level } from "./levels.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { checkPlan, portOrder, readApp } from "./plan.js";
import { APPLICATION, printRails } from "./rails-version.js";
import { Resolver, type CallFile, type RailsManifest } from "./readiness.js";
import { buildReport, listed } from "./report.js";
import { isLeftOut } from "./scaffold.js";
import { File } from "./sibling.js";

interface GemSource {
  files: number;
  defs: number;
  native: boolean;
  constants: string[];
  methods: string[];
}

type Sources = Readonly<Record<string, GemSource | null>>;

interface UnportedGem extends GemResult {
  sites: { [L in Level]?: string[] };
  count: number;
  needs: string[];
  source: Pick<GemSource, "files" | "defs" | "native"> | null;
}

const isNamedFor = (constant: string, gem: string): boolean =>
  plain(constant.split("::")[0]) === plain(gem);

class GemConstants {
  readonly #owners = new Map<string, string[]>();
  readonly #callers = new Map<string, string[]>();
  readonly #unread = new Map<string, string>();
  readonly #autoloaded = new Set<string>();

  constructor(
    private readonly sources: Sources,
    private readonly unported: readonly string[],
    rails: RailsManifest["entities"],
    files: Readonly<Record<string, CallFile>>,
    private readonly resolver: Resolver,
  ) {
    for (const [file, { entities }] of Object.entries(files)) {
      const [, autoloaded] =
        /(?:^|\/)(?:app\/[^/]+\/(?:concerns\/)?|lib\/)(.+)\.rb$/.exec(file) ?? [];
      for (const fqn of Object.keys(entities)) {
        const defined = fqn.toLowerCase().replaceAll("::", "/");
        if (autoloaded?.replaceAll("_", "") === defined) this.#autoloaded.add(fqn);
      }
    }
    const railsNames = new Set(
      Object.keys(rails).flatMap((fqn) =>
        fqn.split("::").map((_, i, path) => path.slice(0, i + 1).join("::")),
      ),
    );
    const add = (table: Map<string, string[]>, key: string, gem: string) =>
      table.set(key, [...(table.get(key) ?? []), gem]);
    for (const [gem, source] of Object.entries(sources)) {
      if (source === null) this.#unread.set(plain(gem), gem);
      for (const constant of source?.constants ?? []) {
        if (!railsNames.has(constant) || isNamedFor(constant, gem))
          add(this.#owners, constant, gem);
      }
      if (!unported.includes(gem)) continue;
      for (const method of source?.methods ?? []) add(this.#callers, method, gem);
      add(this.#callers, `config.${gem.replaceAll("-", "_")}`, gem);
    }
  }

  #defining(fqn: string): string[] | undefined {
    if (this.#autoloaded.has(fqn)) return [];
    const unread = this.#unread.get(plain(fqn));
    const gems = [...(this.#owners.get(fqn) ?? []), ...(unread === undefined ? [] : [unread])];
    if (gems.length === 0) return undefined;
    const isUnported = (gem: string): boolean => this.unported.includes(gem);
    if (gems.every(isUnported)) {
      const named = Object.keys(this.sources).filter((gem) => isNamedFor(fqn, gem));
      return gems.length > 1 && named.length > 0 ? named.filter(isUnported) : gems;
    }
    return gems.filter((gem) => isUnported(gem) && isNamedFor(fqn, gem));
  }

  constant(name: string, owner: string): string[] {
    const nesting = name.startsWith("::") || owner === "" ? [] : owner.split("::");
    const path = name.replace(/^::/, "").split("::");
    const known = this.resolver.constant(name, owner);
    for (let i = nesting.length; i >= 0; i--) {
      const fqn = [...nesting.slice(0, i), ...path].join("::");
      const gems = this.#defining(fqn);
      if (gems) return gems;
      if (fqn === known && !this.resolver.isFromGem(fqn)) return [];
    }
    for (let n = path.length - 1; n > 0; n--) {
      const prefix = path.slice(0, n).join("::");
      const gems = this.#defining(prefix);
      if (gems) return gems;
      const found = this.resolver.constant(prefix, "");
      if (found !== undefined && !this.resolver.isFromGem(found)) return [];
    }
    return [];
  }

  call(file: string, index: number, { name, core, bare, receiver, on }: CallFile["calls"][number]) {
    if (core || (bare && !/\.(rb|rake)$/.test(file))) return [];
    const { type, found, label } = this.resolver.resolve(file, index);
    if (found) return found.gem && this.unported.includes(found.gem) ? [found.gem] : [];
    if (receiver === null) return this.#callers.get(name) ?? [];
    const kind = this.resolver.recordKind(type);
    if (kind === "record" || (kind === "relation" && !on.includes("Enumerable"))) {
      return this.#callers.get(name) ?? [];
    }
    if (!/(^|\.)config$/.test(label)) return [];
    return this.#callers.get(`config.${name.replace(/=$/, "")}`) ?? [];
  }
}

function closure(roots: readonly string[], needsOf: (gem: string) => string[]): string[] {
  const reached = new Set(roots);
  for (const gem of reached) for (const name of needsOf(gem)) reached.add(name);
  return [...reached];
}

async function readSources(
  app: App,
  gems: ReadonlyMap<string, LockedGem>,
  names: readonly string[],
  fetched: readonly string[],
): Promise<Sources> {
  const locked = names.flatMap((name) => {
    const gem = gems.get(name);
    if (gem === undefined) return [];
    const { version, type, remotes, revision = null } = gem;
    return [[name, [version, type, remotes, revision, fetched.includes(name)]] as const];
  });
  const script = File.join(import.meta.dirname, "extract-gems.rb");
  const downloads = File.join(File.dirname(await cacheFile(app.tsRoot)), "gems");
  const args = [script, app.rubyRoot, downloads];
  const stdin = JSON.stringify(Object.fromEntries(locked));
  return JSON.parse(await runRuby("ruby", "load ARGV.shift", args, stdin)) as Sources;
}

async function readSites(
  app: App,
  { entities, gemEntities }: RailsManifest,
  sources: Sources,
  names: readonly string[],
  { cache, rubyFiles }: Awaited<ReturnType<typeof readApp>>,
): Promise<Map<string, UnportedGem["sites"]>> {
  const [files, known] = await readCalls(app, cache, rubyFiles);
  await cache.save();
  const resolver = new Resolver(entities, files, known, gemEntities);
  const constants = new GemConstants(sources, names, entities, files, resolver);
  const sites = new Map<string, UnportedGem["sites"]>(names.map((gem) => [gem, {}]));
  for (const [file, { calls, constants: references }] of Object.entries(files)) {
    if (isLeftOut(file, app.levels)) continue;
    const level = levelOf(file, app.levels);
    const found = [
      ...references.map((r) => [r.line, constants.constant(r.name, r.owner)] as const),
      ...calls.map((call, i) => [call.line, constants.call(file, i, call)] as const),
    ];
    for (const [line, gems] of found.sort(([a], [b]) => a - b)) {
      for (const gem of gems) {
        const own = (sites.get(gem)![level] ??= []);
        if (!own.includes(`${file}:${line}`)) own.push(`${file}:${line}`);
      }
    }
  }
  return sites;
}

export async function readGemOrder(
  app: App,
  isFetched = false,
  ruby?: Awaited<ReturnType<typeof readApp>>,
) {
  if (isSurfaceDisabled("deps", app.levels)) throw new ParityError("the gems level is disabled");
  const rails = await requireManifest(app);
  const results = await compareGems(app.rubyRoot, app, rails);
  const { items } = buildReport(app.name, app.levels, ["deps"], [gemItems(results)]).levels.gems!;
  const excluded = new Set(items.flatMap((i) => (i.excluded === undefined ? [] : [i.gem])));
  const unported = results.filter(
    ({ gem, status }) => ["no port", "partial"].includes(status) && !excluded.has(gem),
  );
  const names = unported.map((g) => g.gem);
  const lockfile = File.join(app.rubyRoot, "Gemfile.lock");
  const { gems } = parseLockfile(await File.readAsync(lockfile));
  const requiresOf = (gem: string): string[] => gems.get(gem)?.requires ?? [];
  const read = results.filter((g) => g.status !== "framework").map((g) => g.gem);
  const sources = await readSources(app, gems, read, isFetched ? names : []);

  const sites = await readSites(app, rails, sources, names, ruby ?? (await readApp(app)));
  const rows = new Map(
    unported.map((result): [string, UnportedGem] => {
      const { gem } = result;
      const { files: rubyFiles, defs, native } = sources[gem] ?? {};
      const own = sites.get(gem)!;
      return [
        gem,
        {
          ...result,
          sites: own,
          count: Object.entries(own).flatMap(([level, at]) => (level === "tests" ? [] : at)).length,
          needs: requiresOf(gem).filter((name) => names.includes(name)),
          source:
            rubyFiles === undefined ? null : { files: rubyFiles, defs: defs!, native: native! },
        },
      ];
    }),
  );
  const byCount = (a: string, b: string): number => rows.get(b)!.count - rows.get(a)!.count;
  const needsOf = (gem: string): string[] => [...rows.get(gem)!.needs].sort(byCount);
  const used = names.filter((gem) => rows.get(gem)!.count > 0);
  const ranked = closure(used, needsOf);
  const steps = portOrder(ranked.sort(byCount), needsOf);
  return {
    steps: steps.map((group) => group.sort(byCount).map((gem) => rows.get(gem)!)),
    unused: [...rows.values()].filter((row) => row.direct && !ranked.includes(row.gem)),
  };
}

function describeGem({ gem, version, status, direct, score, count, source }: UnportedGem): string {
  const notes = [
    ...(score ? [`${score.missing} of ${score.total} methods missing`] : []),
    ...(direct ? [] : ["transitive"]),
    `${count} call sites`,
    source ? `${source.files} Ruby files, ${source.defs} defs` : "source not found",
    ...(source?.native ? ["native extension"] : []),
  ];
  return `${gem}${version === null ? "" : ` ${version}`} (${status}): ${notes.join(", ")}`;
}

function detailLines({ needs, sites }: UnportedGem, isAll: boolean): string[] {
  const lines = needs.length > 0 ? [`needs ${listed(needs, isAll)}`] : [];
  for (const [level, own] of Object.entries(sites)) {
    lines.push(`${level} ${own.length}${level === "tests" ? "" : `: ${listed(own, isAll)}`}`);
  }
  return lines.map((line) => `          ${line}`);
}

export async function planGems(app: App, args: readonly string[]): Promise<number> {
  await checkPlan(app, args, ["--all", "--fetch"]);
  const isAll = args.includes("--all");
  const ruby = await readApp(app);
  await printRails(app, ruby.rubyFiles[APPLICATION]);
  const { steps, unused } = await readGemOrder(app, args.includes("--fetch"), ruby);
  const size = `${steps.flat().length} gems in ${steps.length} steps`;
  console.log(`${app.name} gem order: ${size}, ${unused.length} possibly unused`);
  for (const [i, group] of steps.entries()) {
    const number = `${i + 1}.`.padStart(5);
    const names = group.map((g) => g.gem);
    if (group.length > 1) {
      console.log(`${number} ${listed(names, isAll)}: port together`);
    }
    for (const row of group) {
      console.log(`${group.length > 1 ? "        " : `${number} `}${describeGem(row)}`);
      for (const line of detailLines(row, isAll)) console.log(line);
    }
  }
  if (unused.length > 0) console.log("  possibly unused:");
  for (const row of unused) {
    console.log(`      ${describeGem(row)}`);
    for (const line of detailLines(row, isAll)) console.log(line);
  }
  if ([...steps.flat(), ...unused].some((row) => row.source === null)) {
    const hint = args.includes("--fetch")
      ? "it could not be downloaded, or is a git or path gem that is not installed"
      : "install the bundle, or pass --fetch to download the gems";
    console.log(`  source not found: ${hint}`);
  }
  return 0;
}
