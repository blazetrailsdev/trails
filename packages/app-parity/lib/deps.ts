import type { FileResult } from "./app-compare.js";
import { plain } from "./conventions.js";
import type { App } from "./load-config.js";
import { ParityError } from "./parity-error.js";
import type { GemScore, RailsManifest } from "./readiness.js";
import { formatPct, type LevelReport, type Totals } from "./report.js";
import { File } from "./sibling.js";

const STATUSES = [
  ...(["ported", "ported (local)", "partial", "framework", "not-needed"] as const),
  "no port",
] as const;

export type GemStatus = (typeof STATUSES)[number];

export interface LockedGem {
  version: string | null;
  requires: string[];
  type: string;
  remotes: string[];
  revision?: string;
}

export interface Lockfile {
  gems: Map<string, LockedGem>;
  direct: Set<string>;
}

export interface Mirror {
  source: string;
  ref: string;
  sha: string;
}

export interface PortedGem {
  package: string;
  version: string | null;
  framework?: boolean;
  unpublished?: string;
  local?: boolean;
}

export interface ReplacedGem {
  use?: string;
  reason: string;
  excluded?: boolean;
}

export interface GemRegistry {
  ported: Record<string, PortedGem>;
  notNeeded: Record<string, ReplacedGem | null>;
}

export interface GemResult {
  gem: string;
  version: string | null;
  direct: boolean;
  status: GemStatus;
  package: string | null;
  portedVersion: string | null;
  drift: boolean;
  direction?: "older" | "newer";
  unpublished?: string;
  reason?: string;
  score?: GemScore;
  local?: Record<"api" | "tests", Totals>;
  unscored?: string;
  excluded?: boolean;
}

const SPEC = /^ {4}(\S+) \(([^)]*)\)$/;
const ORIGIN = /^ {2}(remote|revision): (\S.*)$/;
const REQUIREMENT = /^ {6}(\S+)/;
const DEPENDENCY = /^ {2}([^\s!]+)/;

export function parseLockfile(text: string): Lockfile {
  const gems = new Map<string, LockedGem>();
  const direct = new Set<string>();
  let section = "";
  let remotes: string[] = [];
  let revision: string | undefined;
  let gem: LockedGem | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      section = line;
      remotes = [];
      gem = revision = undefined;
    } else if (section === "DEPENDENCIES") {
      const name = DEPENDENCY.exec(line)?.[1];
      if (name !== undefined) direct.add(name);
    } else if (["GEM", "GIT", "PATH"].includes(section)) {
      const [, name, version] = SPEC.exec(line) ?? [];
      const [, origin, value] = ORIGIN.exec(line) ?? [];
      if (origin === "remote") remotes.push(value);
      else if (origin === "revision") revision = value;
      const requirement = REQUIREMENT.exec(line)?.[1];
      if (name !== undefined) {
        gem = gems.get(name) ?? {
          ...{ version: version.split("-")[0], requires: [], type: section, remotes },
          ...(revision !== undefined && { revision }),
        };
        gems.set(name, gem);
      } else if (requirement !== undefined && gem && !gem.requires.includes(requirement)) {
        gem.requires.push(requirement);
      }
    }
  }
  return { gems, direct };
}

function isDrifted(locked: string | null, ported: string | null): boolean {
  if (locked === null || ported === null) return false;
  const minor = (version: string): string => version.split(".").slice(0, 2).join(".");
  return minor(locked) !== minor(ported);
}

export function compareMinor(a: string, b: string): number {
  const [[major, minor = 0], [other, otherMinor = 0]] = [a, b].map((v) => v.split(".").map(Number));
  return major - other || minor - otherMinor;
}

function notNeededFor(gem: string, notNeeded: GemRegistry["notNeeded"]): ReplacedGem | undefined {
  if (Object.hasOwn(notNeeded, gem)) return notNeeded[gem] ?? undefined;
  const prefix = Object.keys(notNeeded)
    .filter((key) => key.endsWith("*") && gem.startsWith(key.slice(0, -1)))
    .sort((a, b) => b.length - a.length)[0];
  return prefix === undefined ? undefined : (notNeeded[prefix] ?? undefined);
}

function neededGems({ gems, direct }: Lockfile, isCovered: (gem: string) => boolean): Set<string> {
  const needed = new Set(direct);
  for (const gem of needed) {
    if (isCovered(gem)) continue;
    for (const name of gems.get(gem)?.requires ?? []) needed.add(name);
  }
  return needed;
}

export function classifyGems(
  lockfile: Lockfile,
  { ported, notNeeded }: GemRegistry,
  scores: Readonly<Record<string, GemScore>> = {},
): GemResult[] {
  const { gems, direct } = lockfile;
  const needed = neededGems(
    lockfile,
    (gem) => Object.hasOwn(ported, gem) || notNeededFor(gem, notNeeded) !== undefined,
  );
  const classify = (gem: string): GemResult => {
    const version = gems.get(gem)?.version ?? null;
    const row = {
      gem,
      version,
      direct: direct.has(gem),
      package: null,
      portedVersion: null,
      drift: false,
    };
    if (Object.hasOwn(ported, gem)) {
      const port = ported[gem];
      const score = port.local || !Object.hasOwn(scores, gem) ? undefined : scores[gem];
      const status = score && score.missing > 0 ? "partial" : "ported";
      return {
        ...row,
        status: port.framework ? "framework" : port.local ? "ported (local)" : status,
        ...(score && { score }),
        package: port.package,
        portedVersion: port.version,
        drift: isDrifted(version, port.version),
        ...(isDrifted(version, port.version) && {
          direction: compareMinor(version!, port.version!) > 0 ? "newer" : "older",
        }),
        ...(port.unpublished !== undefined && { unpublished: port.unpublished }),
      };
    }
    const replaced = notNeededFor(gem, notNeeded);
    if (replaced) {
      const { use = null, ...why } = replaced;
      return { ...row, status: "not-needed", package: use, ...why };
    }
    if (needed.has(gem)) return { ...row, status: "no port" };
    return { ...row, status: "not-needed", reason: "only gems that are covered require it" };
  };
  const names = [...new Set([...direct, ...gems.keys()])].sort();
  return [
    ...names.filter((name) => direct.has(name)),
    ...names.filter((name) => !direct.has(name)),
  ].map(classify);
}

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await File.readAsync(File.join(import.meta.dirname, file)));
}

export async function loadGemRegistry(): Promise<GemRegistry> {
  return {
    ported: (await readJson("gem-registry.json")) as GemRegistry["ported"],
    notNeeded: (await readJson("gem-not-needed.json")) as GemRegistry["notNeeded"],
  };
}

export interface GemOwner {
  gem: string;
  isCovered: boolean;
}

export type GemOwners = (constant: string, isExact?: boolean) => GemOwner | undefined;

export async function readGemOwners(rubyRoot: string, levels: App["levels"]): Promise<GemOwners> {
  const registry = await loadGemRegistry();
  const lock = File.join(rubyRoot, "Gemfile.lock");
  const locked = (await File.isFileAsync(lock)) ? await File.readAsync(lock) : "";
  const { localPackages = {}, exclude } = levels.gems;
  const own = [...Object.keys(localPackages), ...exclude.flatMap(({ gem }) => gem ?? [])];
  const isListed = (gem: string) =>
    Object.hasOwn(registry.ported, gem) || notNeededFor(gem, registry.notNeeded) !== undefined;
  const rows = classifyGems(parseLockfile(locked), registry).map(({ gem }) => {
    return { gem, isCovered: isListed(gem) || own.includes(gem) };
  });
  const replaced = Object.keys(registry.notNeeded).filter((gem) => registry.notNeeded[gem]);
  const known = [...Object.keys(registry.ported), ...replaced];
  const covered = known.map((gem) => ({ gem, isCovered: true }));
  const suffixed = rows.map((row) => [plain(row.gem.replace(/-(rails|ruby)$/, "")), row] as const);
  const owners = [...rows, ...covered].map((owner) => [plain(owner.gem), owner] as const);
  const named = new Map<string, GemOwner>([...suffixed, ...owners]);
  const families = replaced.filter((key) => key.endsWith("-*")).map((key) => key.slice(0, -1));
  const inFamily = rows.filter(
    (row) => row.isCovered && families.some((family) => row.gem.startsWith(family)),
  );
  const unported = rows.filter((row) => !row.isCovered && row.gem.includes("-"));
  const prefixed = new Map(
    [...unported.reverse(), ...inFamily.reverse()].map((owner) => [
      plain(owner.gem.split("-")[0]),
      owner,
    ]),
  );
  const frameworks = new Set(
    Object.keys(registry.ported)
      .filter((gem) => registry.ported[gem].framework)
      .map(plain),
  );
  return (constant, isExact = false) => {
    const path = constant.replace(/^::/, "").split("::");
    if (frameworks.has(plain(path[0]))) return undefined;
    const prefixes = path.map((_, i) => plain(path.slice(0, path.length - i).join("")));
    const found = prefixes.map((prefix) => named.get(prefix)).find((owner) => owner !== undefined);
    return found ?? (isExact ? undefined : prefixed.get(plain(path[0])));
  };
}

async function localPackage(
  gem: string,
  dir: string,
  tsRoot: string,
  locked?: LockedGem,
): Promise<PortedGem> {
  const file = File.join(File.expandPath(dir, tsRoot), "package.json");
  if (!(await File.isFileAsync(file))) {
    throw new ParityError(`levels.gems.localPackages maps ${gem} to ${dir}, which has no package`);
  }
  const manifest = JSON.parse(await File.readAsync(file)) as { name?: string; mirrors?: Mirror[] };
  const { name = dir, mirrors = [] } = manifest;
  const mirror = mirrors.find(({ source }) => source === gem);
  if (mirror === undefined) {
    if (locked?.type === "PATH") return { package: name, version: null, local: true };
    throw new ParityError(
      `levels.gems.localPackages maps ${gem} to ${dir}, whose package.json does not mirror it`,
    );
  }
  const isLocked = locked?.revision !== undefined && locked.revision === mirror.ref;
  const version = isLocked ? locked.version : mirror.ref.replace(/^v(?=\d)/, "");
  return { package: name, version, local: true };
}

export async function compareGems(
  rubyRoot: string,
  app?: Pick<App, "tsRoot" | "levels">,
  { gems }: Pick<RailsManifest, "gems"> = {},
): Promise<GemResult[]> {
  const file = File.join(rubyRoot, "Gemfile.lock");
  if (!(await File.isFileAsync(file))) {
    throw new ParityError(`the deps surface needs ${file}, which does not exist`);
  }
  const registry = await loadGemRegistry();
  const lockfile = parseLockfile(await File.readAsync(file));
  const { localPackages = {}, exclude = [] } = app?.levels.gems ?? {};
  for (const [gem, dir] of Object.entries(localPackages)) {
    delete registry.notNeeded[gem];
    registry.ported[gem] = await localPackage(gem, dir, app!.tsRoot, lockfile.gems.get(gem));
  }
  for (const { gem, reason } of exclude) {
    if (gem === undefined) continue;
    delete registry.ported[gem];
    registry.notNeeded[gem] = { reason, excluded: true };
  }
  return classifyGems(lockfile, registry, gems);
}

const UPGRADES = {
  older: "upgrade in the Rails app before the port",
  newer: "newer in the Rails app than in trails, so no upgrade helps",
} as const;

export function gemItems(gems: readonly GemResult[]): FileResult {
  const statusOf = (status: GemStatus) =>
    status === "no port" ? "missing" : status === "partial" ? "mismatched" : "matched";
  return {
    rubyFile: "Gemfile.lock",
    tsFile: null,
    surface: "deps",
    items: gems
      .filter((g) => g.direct || g.excluded)
      .map(({ gem, status }) => ({ name: gem, gem, line: 1, status: statusOf(status) })),
    extra: [],
  };
}

export function reportGems(
  name: string,
  gems: readonly GemResult[],
  { matched, total, score, excluded, items }: LevelReport,
  isDetailed: boolean,
): void {
  const isExcluded = (g: GemResult): boolean =>
    items.some((i) => i.gem === g.gem && i.excluded !== undefined);
  const counted = gems.filter((g) => g.direct && !isExcluded(g));
  const counts = STATUSES.flatMap((status) => {
    const { length } = counted.filter((g) => g.status === status);
    return length > 0 ? [`${length} ${status}`] : [];
  });
  const drifted = counted.filter((g) => g.drift).length;
  console.log(
    `${name} gems: ${matched}/${total} direct gems (${formatPct(score)})${counts.map((c) => `, ${c}`).join("")}, ${drifted} drifted, ${excluded} excluded`,
  );
  for (const g of gems) {
    const isListed = ["no port", "ported (local)"].includes(g.status) || g.drift;
    if (!isDetailed && !(counted.includes(g) && isListed)) continue;
    const label = g.version === null ? g.gem : `${g.gem} ${g.version}`;
    const notes = [
      ...(g.package === null ? [] : [g.package]),
      ...(g.score?.missing ? [`${g.score.missing} of ${g.score.total} methods missing`] : []),
      ...Object.entries(g.local ?? {}).map(
        ([surface, t]) => `${surface} ${t.matched}/${t.total} (${formatPct(t.score)})`,
      ),
      ...(g.unscored === undefined ? [] : [`not scored: ${g.unscored}`]),
      ...(g.drift ? [`drift: ported from ${g.portedVersion}`] : []),
      ...(g.unpublished === undefined ? [] : [`not on npm: ported in ${g.unpublished}`]),
      ...(g.reason === undefined ? [] : [g.reason]),
      ...(g.direct ? [] : ["transitive"]),
      ...(isExcluded(g) ? ["excluded"] : []),
    ];
    console.log(`  ${g.status}: ${label}${notes.map((note) => `, ${note}`).join("")}`);
    for (const { file, reason } of isDetailed ? (g.score?.excluded ?? []) : []) {
      console.log(`      excluded by design: ${file} (${reason})`);
    }
  }
  for (const [direction, title] of Object.entries(UPGRADES)) {
    const rows = gems.filter((g) => g.direction === direction && !isExcluded(g));
    const listed = rows.filter((g) => g.direct || g.status !== "framework");
    if (listed.length > 0) console.log(`  ${title}:`);
    for (const { gem, version, portedVersion, direct } of listed) {
      const note = direct ? "" : ", transitive";
      console.log(`      ${gem} ${version}, trails ports ${portedVersion}${note}`);
    }
  }
}
