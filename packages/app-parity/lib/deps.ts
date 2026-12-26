import type { FileResult } from "./app-compare.js";
import { ParityError } from "./parity-error.js";
import { File } from "./sibling.js";

export type GemStatus = "ported" | "framework" | "not-needed" | "unported";

export interface LockedGem {
  version: string | null;
  requires: string[];
}

export interface Lockfile {
  gems: Map<string, LockedGem>;
  direct: Set<string>;
}

export interface PortedGem {
  package: string;
  version: string | null;
  framework?: boolean;
  unpublished?: string;
}

export interface ReplacedGem {
  use?: string;
  reason: string;
}

export interface GemRegistry {
  ported: Record<string, PortedGem>;
  notNeeded: Record<string, ReplacedGem>;
}

export interface GemResult {
  gem: string;
  version: string | null;
  direct: boolean;
  status: GemStatus;
  package: string | null;
  portedVersion: string | null;
  drift: boolean;
  unpublished?: string;
  reason?: string;
}

const SPEC = /^ {4}(\S+) \(([^)]*)\)$/;
const REQUIREMENT = /^ {6}(\S+)/;
const DEPENDENCY = /^ {2}([^\s!]+)/;

export function parseLockfile(text: string): Lockfile {
  const gems = new Map<string, LockedGem>();
  const direct = new Set<string>();
  let section = "";
  let gem: LockedGem | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (/^\S/.test(line)) {
      section = line;
      gem = undefined;
    } else if (section === "DEPENDENCIES") {
      const name = DEPENDENCY.exec(line)?.[1];
      if (name !== undefined) direct.add(name);
    } else if (["GEM", "GIT", "PATH"].includes(section)) {
      const [, name, version] = SPEC.exec(line) ?? [];
      const requirement = REQUIREMENT.exec(line)?.[1];
      if (name !== undefined) {
        gem = gems.get(name) ?? { version: version.split("-")[0], requires: [] };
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

function neededGems({ gems, direct }: Lockfile, isCovered: (gem: string) => boolean): Set<string> {
  const needed = new Set(direct);
  for (const gem of needed) {
    if (isCovered(gem)) continue;
    for (const name of gems.get(gem)?.requires ?? []) needed.add(name);
  }
  return needed;
}

export function classifyGems(lockfile: Lockfile, { ported, notNeeded }: GemRegistry): GemResult[] {
  const { gems, direct } = lockfile;
  const needed = neededGems(
    lockfile,
    (gem) => Object.hasOwn(ported, gem) || Object.hasOwn(notNeeded, gem),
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
      return {
        ...row,
        status: port.framework ? "framework" : "ported",
        package: port.package,
        portedVersion: port.version,
        drift: isDrifted(version, port.version),
        ...(port.unpublished !== undefined && { unpublished: port.unpublished }),
      };
    }
    if (Object.hasOwn(notNeeded, gem)) {
      const { use = null, reason } = notNeeded[gem];
      return { ...row, status: "not-needed", package: use, reason };
    }
    if (needed.has(gem)) return { ...row, status: "unported" };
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

export async function compareGems(rubyRoot: string): Promise<GemResult[]> {
  const file = File.join(rubyRoot, "Gemfile.lock");
  if (!(await File.isFileAsync(file))) {
    throw new ParityError(`the deps surface needs ${file}, which does not exist`);
  }
  return classifyGems(parseLockfile(await File.readAsync(file)), await loadGemRegistry());
}

export function gemItems(gems: readonly GemResult[]): FileResult {
  return {
    rubyFile: "Gemfile.lock",
    tsFile: null,
    surface: "deps",
    items: gems.map(({ gem, status }) => ({
      name: gem,
      line: 1,
      status: status === "unported" ? "missing" : "matched",
    })),
    extra: [],
  };
}

export function reportGems(name: string, gems: readonly GemResult[], isDetailed: boolean): void {
  const count = (status: GemStatus): number => gems.filter((g) => g.status === status).length;
  const blockers = gems.filter((g) => g.direct && g.status === "unported");
  const drifted = gems.filter((g) => g.drift);
  console.log(
    `${name} deps: ${gems.length - count("unported")}/${gems.length} gems covered (${count("ported")} ported, ${count("framework")} framework, ${count("not-needed")} not needed, ${count("unported")} unported), ${blockers.length} blocker(s), ${drifted.length} drifted`,
  );
  const label = (g: GemResult): string => (g.version === null ? g.gem : `${g.gem} ${g.version}`);
  for (const g of blockers) console.log(`  blocker: ${label(g)} is not ported`);
  const listed = gems.filter((g) => g.direct || isDetailed);
  for (const g of listed.filter((g) => !g.direct && g.status === "unported")) {
    console.log(`  unported: ${label(g)}`);
  }
  for (const g of listed.filter((g) => g.drift)) {
    console.log(`  drift: ${label(g)}, ported from ${g.portedVersion} as ${g.package}`);
  }
  for (const g of listed.filter((g) => g.unpublished !== undefined)) {
    console.log(`  not on npm: ${label(g)}, ported in ${g.unpublished}`);
  }
  if (!isDetailed) return;
  for (const g of gems.filter((g) => g.direct && g.status === "not-needed")) {
    console.log(`  not needed: ${label(g)}, ${g.reason}${g.package ? ` (${g.package})` : ""}`);
  }
}
