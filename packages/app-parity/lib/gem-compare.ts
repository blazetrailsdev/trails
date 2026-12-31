import { compareApp, extractRuby, isAboveFloor, openCache, writeFloors } from "./app-compare.js";
import type { RubyFile } from "./app-compare.js";
import type { GemResult, Mirror } from "./deps.js";
import type { ExtractCache } from "./extract-cache.js";
import { LEVELS, resolveLevels, type FloorsConfig, type LevelsConfig } from "./levels.js";
import { importConfig, type App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import { buildReport, drilldown, levelLine, type LevelReport, type Report } from "./report.js";
import { Dir, File, readJson } from "./sibling.js";

interface GemUnit {
  tsRoot?: string;
  testRoot?: string;
  rubyRoot?: string;
}

interface GemConfig {
  sources?: readonly { name: string; version: string }[];
  units?: readonly GemUnit[];
  floors?: FloorsConfig;
}

interface GemPackage {
  app: App;
  mirror: Mirror;
}

export const GEM_SURFACES = ["api", "tests"] as const;

export type GemSurface = (typeof GEM_SURFACES)[number];

export const GATES_NOT_RUN = [
  "calls",
  "call arguments",
  "signatures",
  "visibility",
  "extra public names",
  "test assertions",
  "committed marks",
] as const;

const GEM_LEVELS: LevelsConfig = Object.fromEntries(
  LEVELS.filter((level) => !["tests", "other"].includes(level)).map((l) => [l, { paths: [] }]),
);

const OPTIONS = ["--json", "--missing", "--write-floors"];

const GENERATOR_TEMPLATE = /(^|\/)generators\/(.+\/)?templates\//;

const LIB = /^(?:\.\/)?(?:(.+)\/)?lib\/?$/;

export async function extractGem(
  app: Pick<App, "rubyRoot" | "levels">,
  cache?: ExtractCache,
): Promise<Record<string, RubyFile>> {
  const files = Object.entries(await extractRuby(app, cache));
  return Object.fromEntries(
    files.filter(([file]) => !GENERATOR_TEMPLATE.test(file) && !/\.rake$/.test(file)),
  );
}

async function loadGem(dir: string): Promise<GemPackage> {
  const configFile = File.join(dir, "parity.config.ts");
  if (!(await File.isFileAsync(configFile))) throw new ParityError(`${configFile} does not exist`);
  const config = ((await importConfig(configFile)) ?? {}) as GemConfig;
  const { sources = [], units = [], floors } = config;
  const [ts, ruby] = [units[0]?.tsRoot, units[0]?.rubyRoot].map((root) => LIB.exec(root ?? ""));
  if (sources.length !== 1 || units.length !== 1 || !ts || !ruby) {
    throw new ParityError(
      `${configFile} needs one source, and one unit whose tsRoot and rubyRoot are lib directories`,
    );
  }
  const [{ name, version }] = sources;
  const [, own = ""] = ts;
  if (own !== "" && !dir.endsWith(`/${own}`)) {
    throw new ParityError(`${configFile}: tsRoot ${units[0].tsRoot} is not in ${dir}`);
  }
  const testRoot = File.join(own, "test").replace(/^\//, "");
  const { testRoot: given = testRoot } = units[0];
  if (given.replace(/^\.\/|\/$/g, "") !== testRoot) {
    throw new ParityError(`${configFile}: testRoot ${given} has to be ${testRoot}`);
  }
  const root = own === "" ? dir : dir.slice(0, -own.length - 1);
  const rubyRoot = File.expandPath(ruby[1] ?? ".", root);
  if (!(await File.isDirectoryAsync(rubyRoot))) {
    throw new ParityError(
      `${rubyRoot} does not exist: put the source of ${name} ${version} there, or run trails-parity gem init ${name} in an app that locks it`,
    );
  }
  const manifest = File.join(dir, "package.json");
  const { mirrors = [] } = await readJson<{ mirrors?: Mirror[] }>(manifest, {});
  const mirror = mirrors.find(({ source }) => source === name);
  if (mirror?.ref !== version) {
    const at = mirror === undefined ? "does not mirror it" : `mirrors ${mirror.ref}`;
    throw new ParityError(`${configFile} scores ${name} ${version}, but ${manifest} ${at}`);
  }
  if (typeof mirror.sha !== "string" || mirror.sha === "") {
    throw new ParityError(`${manifest}: the mirrors entry of ${name} needs a sha`);
  }
  let levels: App["levels"];
  try {
    levels = resolveLevels(GEM_LEVELS, GEM_SURFACES, floors);
  } catch (error) {
    if (error instanceof ParityError) throw new ParityError(`${configFile}: ${error.message}`);
    throw error;
  }
  const app = { name, rubyRoot, tsRoot: dir, levels, surfaces: GEM_SURFACES, floors, configFile };
  return { app, mirror };
}

async function compareGem(app: App): Promise<Report> {
  const cache = await openCache(app);
  const results = await compareApp(app, await extractGem(app, cache), cache);
  await cache.save();
  const counted = results
    .map((result) => ({ ...result, items: result.items.filter((i) => i.kind !== "class") }))
    .filter((result, i) => result.items.length > 0 || results[i].items.length === 0);
  return buildReport(app.name, app.levels, GEM_SURFACES, counted);
}

const levelsOf = ({ levels }: Report): Record<GemSurface, LevelReport> => ({
  api: levels.other!,
  tests: levels.tests!,
});

export async function scoreLocalGems(
  { tsRoot, levels }: Pick<App, "tsRoot" | "levels">,
  gems: readonly GemResult[],
): Promise<GemResult[]> {
  const scored: GemResult[] = [];
  for (const row of gems) {
    if (row.status !== "ported (local)") {
      scored.push(row);
      continue;
    }
    try {
      const { app } = await loadGem(File.expandPath(levels.gems.localPackages![row.gem], tsRoot));
      if (app.name !== row.gem) throw new ParityError(`${app.configFile} scores ${app.name}`);
      const { api, tests } = (await compareGem(app)).surfaces;
      scored.push({ ...row, local: { api: api!, tests: tests! } });
    } catch (error) {
      if (!(error instanceof ParityError)) throw error;
      scored.push({ ...row, unscored: error.message });
    }
  }
  return scored;
}

function gemJson({ source, ref, sha }: Mirror, report: Report): unknown {
  const entries = Object.entries(levelsOf(report));
  return {
    schemaVersion: 1,
    gem: source,
    version: ref,
    sha,
    scores: Object.fromEntries(
      entries.map(([surface, { matched, total, score }]) => [surface, { matched, total, score }]),
    ),
    gatesNotRun: GATES_NOT_RUN,
    files: entries.flatMap(([, { files, items }]) =>
      files.map(({ surface, rubyFile, tsFile, matched, total, extra }) => ({
        ...{ surface, rubyFile, tsFile, matched, total },
        missing: items
          .filter((i) => i.rubyFile === rubyFile && i.status !== "matched")
          .map(({ name, line, status }) => ({ name, line, status })),
        extra,
      })),
    ),
  };
}

export async function gem(args: readonly string[]): Promise<number> {
  const [dir, ...rest] = [...args].sort((a, b) => +a.startsWith("-") - +b.startsWith("-"));
  if (dir === undefined || rest.some((arg) => !OPTIONS.includes(arg)) || dir.startsWith("-")) {
    throw new ParityError(`usage: trails-parity gem <dir> [${OPTIONS.join("] [")}]`);
  }
  if (rest.includes("--json") && rest.includes("--write-floors")) {
    throw new ParityError("--json checks no floor; run --write-floors without it");
  }
  const { app, mirror } = await loadGem(File.expandPath(dir, Dir.pwd()));
  const report = await compareGem(app);
  if (rest.includes("--json")) {
    console.log(JSON.stringify(gemJson(mirror, report), null, 2));
    return 0;
  }
  const label = `${mirror.source} ${mirror.ref}`;
  const checks: boolean[] = [];
  for (const [surface, level] of Object.entries(levelsOf(report)) as [GemSurface, LevelReport][]) {
    console.log(levelLine(label, surface, level));
    if (rest.includes("--missing")) for (const line of drilldown(level, true)) console.log(line);
    checks.push(isAboveFloor(`${label} ${surface}`, level.score, app.floors?.[surface]));
  }
  console.log(`  not run: ${GATES_NOT_RUN.join(", ")}`);
  if (rest.includes("--write-floors")) await writeFloors(app, report);
  return checks.every(Boolean) ? 0 : 1;
}
