import { ParityError } from "./parity-error.js";
import { File } from "./sibling.js";
import { STRUCTURE_SQL_DIALECTS, type StructureSqlDialect } from "./sql-tokens.js";

type NoKeys = Record<never, never>;

export const SUBLEVELS = ["jobs", "mailers", "channels"] as const;

export type Sublevel = (typeof SUBLEVELS)[number];

export const TEST_FRAMEWORKS = ["auto", "minitest", "rspec"] as const;

export type TestFramework = (typeof TEST_FRAMEWORKS)[number];

export const NAME_JOINS = ["nested", "leaf"] as const;

export type NameJoin = (typeof NAME_JOINS)[number];

export type LevelMacros = Readonly<Record<string, readonly string[]>>;

export interface LevelRegistry {
  schema: {
    databases?: Readonly<Record<string, string>>;
    migrations?: boolean;
    structureSqlDialect?: StructureSqlDialect;
  };
  models: { macros?: LevelMacros };
  controllers: { filters?: readonly string[] };
  routes: NoKeys;
  views: { extensions?: Readonly<Record<string, string>> };
  jobs: { macros?: LevelMacros } & { readonly [S in Sublevel]?: { disabled?: Disabled } };
  gems: { localPackages?: Readonly<Record<string, string>> };
  config: NoKeys;
  tests: { framework?: TestFramework; nameJoin?: NameJoin };
  other: { macros?: LevelMacros };
}

export type Level = keyof LevelRegistry;

type LevelTable = {
  readonly [L in Level]: {
    readonly paths: readonly string[];
    readonly keys: readonly (keyof LevelRegistry[L])[];
  };
};

export const LEVEL_TABLE: LevelTable = {
  schema: {
    paths: ["db/*schema.rb", "db/*structure.sql", "db/*migrate/**"],
    keys: ["databases", "migrations", "structureSqlDialect"],
  },
  models: { paths: ["app/models/**"], keys: ["macros"] },
  controllers: { paths: ["app/controllers/**"], keys: ["filters"] },
  routes: { paths: ["config/routes.rb", "config/routes/**"], keys: [] },
  views: { paths: ["app/views/**", "app/helpers/**"], keys: ["extensions"] },
  jobs: {
    paths: ["app/jobs/**", "app/mailers/**", "app/channels/**"],
    keys: ["macros", ...SUBLEVELS],
  },
  gems: { paths: ["Gemfile.lock"], keys: ["localPackages"] },
  config: {
    paths: ["config/application.rb", "config/environments/**", "config/initializers/**"],
    keys: [],
  },
  tests: { paths: ["test/**", "spec/**"], keys: ["framework", "nameJoin"] },
  other: { paths: [], keys: ["macros"] },
};

export const LEVELS = Object.keys(LEVEL_TABLE) as readonly Level[];

export interface Disabled {
  reason: string;
}

export interface Exclusion {
  path: string;
  item?: string;
  reason: string;
}

const NAMED_BY = { config: "setting", routes: "route", gems: "gem" } as const;

type NamedBy = typeof NAMED_BY;
type NamedExclusion<K extends NamedBy[keyof NamedBy]> = { [N in K]: string } & { reason: string };

export type AnyExclusion = Partial<Exclusion> & { [K in NamedBy[keyof NamedBy]]?: string } & {
  reason: string;
};

export interface LevelConfiguration {
  paths?: readonly string[];
  floor?: number;
}

export interface LevelExclusions<E> {
  exclude?: readonly E[];
  disabled?: Disabled;
}

export type LevelsConfig = {
  [L in Level]?: LevelConfiguration &
    LevelRegistry[L] &
    LevelExclusions<Exclusion | (L extends keyof NamedBy ? NamedExclusion<NamedBy[L]> : never)>;
};

export const SURFACE_LEVELS = {
  api: ["models", "controllers", "routes", "views", "jobs", "config", "other"],
  tests: ["tests"],
  models: ["models"],
  schema: ["schema"],
  deps: ["gems"],
} as const satisfies Record<string, readonly Level[]>;

export type SurfaceAlias = keyof typeof SURFACE_LEVELS;

export type FloorsConfig = { [S in SurfaceAlias]?: number };

export interface ResolvedLevel {
  paths: readonly string[];
  floor?: number;
  exclude: readonly AnyExclusion[];
  disabled?: Disabled;
}

export type ResolvedLevels = { [L in Level]: ResolvedLevel & LevelRegistry[L] };

const LEVEL_KEYS = ["paths", "floor", "exclude", "disabled"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isWord = (value: unknown): boolean => typeof value === "string" && /^\w+$/.test(value);

function checkKeys(at: string, what: string, value: unknown, known: readonly string[]): void {
  if (!isObject(value)) throw new ParityError(`${at} must be an object`);
  const unknown = Object.keys(value).filter((k) => !known.includes(k));
  if (unknown.length > 0) {
    throw new ParityError(
      `${at}: unknown ${what} ${unknown.join(", ")}; known: ${known.join(", ")}`,
    );
  }
}

function checkReason(at: string, value: unknown, keys: readonly string[]): void {
  checkKeys(at, "key", value, [...keys, "reason"]);
  const { reason } = value as { reason?: unknown };
  if (typeof reason !== "string" || reason.trim() === "") {
    throw new ParityError(`${at} needs a non-empty reason`);
  }
}

function checkFloor(at: string, floor: unknown): void {
  if (floor === undefined) return;
  if (typeof floor !== "number" || !(floor >= 0 && floor <= 100)) {
    throw new ParityError(`${at} must be a percentage from 0 to 100`);
  }
}

function checkLevel(at: string, level: Level, config: LevelsConfig[Level]): void {
  checkKeys(at, "key", config, [...LEVEL_KEYS, ...LEVEL_TABLE[level].keys]);
  const { paths, floor, exclude, disabled } = config as Record<string, unknown>;
  const { filters = [], extensions = {} } = config as Record<string, unknown>;
  const { databases = {}, migrations = true, macros = {} } = config as Record<string, unknown>;
  if (!(isObject(databases) && Object.entries(databases).flat().every(isWord))) {
    throw new ParityError(`${at}.databases must map a database to its schema file stem`);
  }
  const { framework = "auto", nameJoin = "nested" } = config as Record<string, unknown>;
  if (!TEST_FRAMEWORKS.some((f) => f === framework)) {
    throw new ParityError(`${at}.framework must be one of ${TEST_FRAMEWORKS.join(", ")}`);
  }
  if (!NAME_JOINS.some((j) => j === nameJoin)) {
    throw new ParityError(`${at}.nameJoin must be one of ${NAME_JOINS.join(", ")}`);
  }
  if (typeof migrations !== "boolean") throw new ParityError(`${at}.migrations must be a boolean`);
  const { structureSqlDialect = "sqlite" } = config as Record<string, unknown>;
  if (!STRUCTURE_SQL_DIALECTS.some((d) => d === structureSqlDialect)) {
    throw new ParityError(`${at}.structureSqlDialect must be ${STRUCTURE_SQL_DIALECTS.join("|")}`);
  }
  const { localPackages = {} } = config as Record<string, unknown>;
  if (!isObject(localPackages) || Object.values(localPackages).some((p) => typeof p !== "string")) {
    throw new ParityError(`${at}.localPackages must map a gem to a package directory`);
  }
  const isKeyList = (keys: unknown): boolean => Array.isArray(keys) && keys.every(isWord);
  if (!(isObject(macros) && Object.entries(macros).every(([m, k]) => isWord(m) && isKeyList(k)))) {
    throw new ParityError(`${at}.macros must map a macro name to an array of option keys`);
  }
  if (!(Array.isArray(filters) && filters.every(isWord))) {
    throw new ParityError(`${at}.filters must be an array of macro names`);
  }
  if (!(isObject(extensions) && Object.entries(extensions).flat().every(isWord))) {
    throw new ParityError(`${at}.extensions must map one extension to another, without dots`);
  }
  if (paths !== undefined && !(Array.isArray(paths) && paths.every((p) => typeof p === "string"))) {
    throw new ParityError(`${at}.paths must be an array of globs`);
  }
  checkFloor(`${at}.floor`, floor);
  if (exclude !== undefined && !Array.isArray(exclude)) {
    throw new ParityError(`${at}.exclude must be an array`);
  }
  const key = Object.hasOwn(NAMED_BY, level) ? NAMED_BY[level as keyof NamedBy] : undefined;
  for (const [i, exclusion] of ((exclude ?? []) as AnyExclusion[]).entries()) {
    if (key !== undefined && exclusion?.[key] !== undefined) {
      checkReason(`${at}.exclude[${i}]`, exclusion, [key]);
      if (typeof exclusion[key] === "string") continue;
      throw new ParityError(`${at}.exclude[${i}].${key} must be a string`);
    }
    checkReason(`${at}.exclude[${i}]`, exclusion, ["path", "item"]);
    if (typeof exclusion.path !== "string") {
      throw new ParityError(`${at}.exclude[${i}] needs a path`);
    }
    if (exclusion.item !== undefined && typeof exclusion.item !== "string") {
      throw new ParityError(`${at}.exclude[${i}].item must be a string`);
    }
  }
  if (disabled !== undefined) checkReason(`${at}.disabled`, disabled, []);
  if (level !== "jobs") return;
  for (const sublevel of SUBLEVELS) {
    const { [sublevel]: settings } = config as Record<string, { disabled?: unknown } | undefined>;
    if (settings === undefined) continue;
    const name = `${at}.${sublevel}`;
    checkKeys(name, "key", settings, ["disabled"]);
    if (settings.disabled !== undefined) checkReason(`${name}.disabled`, settings.disabled, []);
  }
}

export function isSurfaceDisabled(surface: SurfaceAlias, levels: ResolvedLevels): boolean {
  return SURFACE_LEVELS[surface].every((level) => levels[level].disabled !== undefined);
}

export function resolveLevels(
  levels: LevelsConfig = {},
  surfaces?: readonly SurfaceAlias[],
  floors: FloorsConfig = {},
): ResolvedLevels {
  const aliases = Object.keys(SURFACE_LEVELS) as SurfaceAlias[];
  checkKeys("levels", "level", levels, LEVELS);
  checkKeys("floors", "surface", floors, aliases);
  for (const surface of aliases) checkFloor(`floors.${surface}`, floors[surface]);
  const unknown = (surfaces ?? []).filter((s) => !aliases.includes(s));
  if (unknown.length > 0) {
    throw new ParityError(`unknown surface ${unknown.join(", ")}; known: ${aliases.join(", ")}`);
  }
  for (const surface of ["api", "models"] as const) {
    if (floors[surface] !== undefined && surfaces && !surfaces.includes(surface)) {
      throw new ParityError(`floors.${surface} is given, but surfaces leaves ${surface} out`);
    }
  }
  const enabled = new Set<Level>(surfaces ? surfaces.flatMap((s) => SURFACE_LEVELS[s]) : LEVELS);
  const levelFloors: Partial<Record<Level, number>> = {
    tests: floors.tests,
    schema: floors.schema,
    gems: floors.deps,
  };
  const resolved = LEVELS.map((level): [Level, ResolvedLevel] => {
    const config = levels[level] ?? {};
    checkLevel(`levels.${level}`, level, config);
    const disabled =
      config.disabled ?? (enabled.has(level) ? undefined : { reason: "not in surfaces" });
    const given = [config.floor, levelFloors[level]].filter((f) => f !== undefined);
    const floor = given.length > 0 ? Math.max(...given) : undefined;
    if (disabled && floor !== undefined) {
      throw new ParityError(`the ${level} level has a floor, but is disabled (${disabled.reason})`);
    }
    return [
      level,
      {
        ...config,
        paths: config.paths ?? LEVEL_TABLE[level].paths,
        floor,
        exclude: config.exclude ?? [],
        disabled,
      },
    ];
  });
  const result = Object.fromEntries(resolved) as ResolvedLevels;
  for (const surface of ["api", "models"] as const) {
    if (floors[surface] === undefined || !isSurfaceDisabled(surface, result)) continue;
    const levelsOf = `every level of the ${surface} surface`;
    throw new ParityError(`floors.${surface} is given, but ${levelsOf} is disabled`);
  }
  return result;
}

export function globOf(path: string): string {
  return path.replace(/(^|\/)\*\*$/, "$1**/*");
}

export function isPathMatch(glob: string, file: string): boolean {
  return File.fnmatch(globOf(glob), file, File.FNM_PATHNAME | File.FNM_EXTGLOB | File.FNM_DOTMATCH);
}

export function levelOf(file: string, levels: ResolvedLevels): Level {
  const claims = LEVELS.flatMap((level) => {
    const glob = levels[level].paths.find((p) => isPathMatch(p, file));
    return glob === undefined ? [] : [{ level, glob }];
  });
  if (claims.length > 1) {
    const named = claims.map((c) => `${c.level} ("${c.glob}")`).join(" and ");
    throw new ParityError(`${file} is claimed by two levels: ${named}`);
  }
  return claims[0]?.level ?? "other";
}

const DEFAULT_LEVELS = resolveLevels();

export function roleOf(file: string, levels: ResolvedLevels): Level {
  const level = levelOf(file, levels);
  return level === "other" ? levelOf(file, DEFAULT_LEVELS) : level;
}

export function configuredGlobs(levels: ResolvedLevels): { level: Level; glob: string }[] {
  const configured = LEVELS.filter((level) => levels[level].paths !== LEVEL_TABLE[level].paths);
  return configured.flatMap((level) => levels[level].paths.map((glob) => ({ level, glob })));
}

export function sublevelOf(level: Level, file: string): Sublevel | undefined {
  if (level !== "jobs") return undefined;
  return SUBLEVELS.find((sublevel) => isPathMatch(`**/app/${sublevel}/**`, file)) ?? "jobs";
}

const TESTED: Readonly<Record<string, Level>> = {
  requests: "controllers",
  routing: "routes",
};

export function testedLevelOf(file: string, levels: ResolvedLevels): Level {
  const [, root, tested] = /^(.*\/)?(?:test|spec)\/(.+)$/.exec(file) ?? [undefined, "", file];
  const [directory] = tested.split("/");
  if (Object.hasOwn(TESTED, directory)) return TESTED[directory];
  const found = [`app/${tested}`, tested].map((path) => roleOf(`${root ?? ""}${path}`, levels));
  return found.find((level) => level !== "other" && level !== "tests") ?? "other";
}

export function isSpec(file: string, { tests }: ResolvedLevels): boolean {
  const { framework = "auto" } = tests;
  if (framework !== "auto") return framework === "rspec";
  return /_spec\.rb$/.test(file) || (/(^|\/)spec\//.test(file) && !/_test\.rb$/.test(file));
}

export function disabledFor(file: string, level: Level, levels: ResolvedLevels) {
  const sublevel = sublevelOf(level, file);
  return levels[level].disabled ?? (sublevel && levels.jobs[sublevel]?.disabled);
}
