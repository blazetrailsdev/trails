import { getChildProcessAsync } from "@blazetrails/ruby-compat/child-process-adapter";
import { env } from "@blazetrails/ruby-compat/process-adapter";

import { SOURCES } from "../../vendor/sources.js";
import type { UpstreamSource } from "@blazetrails/parity/vendored-sources";
import { COUPLED_PINS, declaredRanges } from "./coupled-pins.js";
import { COPY, type ParserDrift, parserDrift } from "./trailmap-parsers.js";
import { installedVersions, type Manifest, manifests, ROOT } from "./workspace.js";

export const STEPS = ["patch", "minor", "major"] as const;
export type Step = (typeof STEPS)[number];

/** `null` for a commit pin. A prerelease's letters land in its prefix, so it matches no pin's. */
export function tagVersion(tag: string): { prefix: string; parts: number[] } | null {
  if (/^[0-9a-f]{40}$/.test(tag)) return null;
  const match = /^(.*?)(\d+(?:[._]\d+)*)$/.exec(tag);
  if (!match) return null;
  return { prefix: match[1] === "v" ? "" : match[1], parts: match[2].split(/[._]/).map(Number) };
}

function compareParts(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

type NewerTag = { tag: string; step: Step; parts: number[] };

/** The newest release tag at each step past `ref`; `null` when no tag has the pin's shape. */
export function newerTags(ref: string, tags: readonly string[]): NewerTag[] | null {
  const pin = tagVersion(ref);
  if (!pin) return null;
  const releases = tags.flatMap((tag) => {
    const version = tagVersion(tag);
    return version?.prefix === pin.prefix ? [{ tag, parts: version.parts }] : [];
  });
  if (releases.length === 0) return null;
  const newer = releases
    .filter(({ parts }) => compareParts(parts, pin.parts) > 0)
    .sort((a, b) => compareParts(a.parts, b.parts));
  const differs = (parts: number[], i: number) => (parts[i] ?? 0) !== (pin.parts[i] ?? 0);
  const stepOf = (parts: number[]): Step =>
    differs(parts, 0) ? "major" : differs(parts, 1) ? "minor" : "patch";
  return STEPS.flatMap((step) => {
    const newest = newer.filter(({ parts }) => stepOf(parts) === step).at(-1);
    return newest ? [{ ...newest, step }] : [];
  });
}

/** Gem name → version, from a Gemfile.lock's `specs:` entries. */
export function lockedGems(lock: string): Map<string, string> {
  return new Map(
    [...lock.matchAll(/^ {4}(\S+) \((\d+(?:\.\d+)*)[^)]*\)$/gm)].map((m) => [m[1], m[2]]),
  );
}

type Lock = { label: string; gems: ReadonlyMap<string, string> };

type Hold = { upTo: number[] | null; reason: string };

const LOCKS = ["rails", "campfire"];
const MRI = ["ruby", "did_you_mean"];

/**
 * vendor/README.md's dependent-source rule: a pin at or behind the version a
 * lock resolves follows that lock, and a pin past it does not.
 * `upTo` is the newest version the hold allows, and `null` allows none.
 */
export function holdOf(source: UpstreamSource, locks: readonly Lock[]): Hold | null {
  if (LOCKS.includes(source.name)) return null;
  if (MRI.includes(source.name)) {
    const ruby = SOURCES.find((s) => s.name === "ruby")!.origin.ref;
    return { upTo: null, reason: `follows the MRI version the port cites, ${ruby}` };
  }
  const pin = tagVersion(source.origin.ref);
  if (!pin) return null;
  for (const { label, gems } of locks)
    for (const gem of [source.name, ...source.packages.map((p) => p.name)]) {
      const locked = gems.get(gem);
      if (locked === undefined) continue;
      const upTo = locked.split(".").map(Number);
      if (compareParts(pin.parts, upTo) <= 0)
        return { upTo, reason: `${label} resolves ${gem} (${locked})` };
    }
  return null;
}

export interface SourceDrift {
  name: string;
  ref: string;
  available: NewerTag[];
  held: NewerTag[];
  reason: string | null;
  unwatched?: string;
  unreachable?: string;
}

export function sourceDrift(
  source: UpstreamSource,
  tags: readonly string[] | Error,
  locks: readonly Lock[],
): SourceDrift {
  const { ref } = source.origin;
  const drift: SourceDrift = { name: source.name, ref, available: [], held: [], reason: null };
  if (tagVersion(ref) === null) return { ...drift, unwatched: "pinned to a commit" };
  if (tags instanceof Error) return { ...drift, unreachable: tags.message };
  const newer = newerTags(ref, tags);
  if (newer === null) return { ...drift, unwatched: "no tag has the pin's shape" };
  const hold = holdOf(source, locks);
  if (hold === null) return { ...drift, available: newer };
  const { upTo, reason } = hold;
  const allows = (parts: number[] = []) => upTo !== null && compareParts(parts, upTo) <= 0;
  const allowed = tags.filter((tag) => allows(tagVersion(tag)?.parts));
  const held = newer.filter(({ parts }) => !allows(parts));
  return { ...drift, available: newerTags(ref, allowed) ?? [], held, reason };
}

/** `pnpm outdated --format json` keeps one entry per name, so the installed versions come from the lockfile. */
export function npmMajors(
  outdated: Readonly<Record<string, { latest: string }>>,
  installed: ReadonlyMap<string, ReadonlySet<string>>,
): { name: string; installed: string[]; latest: string }[] {
  return Object.entries(outdated)
    .filter(([name]) => !COUPLED_PINS.some((pin) => pin.matches.test(name)))
    .flatMap(([name, { latest }]) => {
      const behind = [...(installed.get(name) ?? [])].filter(
        (version) => parseInt(version, 10) < parseInt(latest, 10),
      );
      return behind.length > 0 ? [{ name, installed: behind.sort(), latest }] : [];
    })
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

export interface Report {
  sources: SourceDrift[];
  /** The sources whose lock could not be read. */
  missingLocks: string[];
  outdated: Record<string, { latest: string }> | Error;
  installed: ReadonlyMap<string, ReadonlySet<string>>;
  manifests: readonly Manifest[];
  parsers: ParserDrift;
}

export const code = (text: string): string => `\`${text.replace(/[`|\s]+/g, " ").trim()}\``;

export function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
  if (rows.length === 0) return "None.";
  const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

export function render(report: Report): string {
  const { sources, missingLocks, outdated, installed } = report;
  const at = (tags: readonly NewerTag[], step: Step) => {
    const found = tags.find((t) => t.step === step);
    return found ? code(found.tag) : "";
  };
  const tagCells = (s: SourceDrift, tags: readonly NewerTag[]) => [
    s.name,
    code(s.ref),
    ...STEPS.map((step) => at(tags, step)),
  ];
  const columns = ["Source", "Pinned", ...STEPS];
  const latest = (name: string, ranges: readonly string[]) => {
    if (outdated instanceof Error) return "unknown";
    const real = /^npm:(.+)@/.exec(ranges[0])?.[1] ?? name;
    const key = [name, real].find((n) => Object.hasOwn(outdated, n));
    return key === undefined ? "as pinned" : code(outdated[key].latest);
  };
  const coupled = COUPLED_PINS.flatMap(({ matches, follows }) =>
    [...declaredRanges(report.manifests, matches)].map(([name, ranges]) => [
      code(name),
      [...ranges.keys()].map(code).join(", "),
      latest(name, [...ranges.keys()]),
      follows,
    ]),
  );
  const list = (items: readonly string[]) =>
    items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : "None.";

  return [
    "Written by `pnpm deps:drift` and replaced each week. A person starts every bump (RFC 0284).",
    "## Ruby sources with a newer tag",
    ...missingLocks.map(
      (name) => `The Gemfile.lock of ${name} could not be read, so its holds are missing below.`,
    ),
    table(
      columns,
      sources.filter((s) => s.available.length > 0).map((s) => tagCells(s, s.available)),
    ),
    "## Held Ruby sources",
    table(
      [...columns, "Held by"],
      sources.filter((s) => s.held.length > 0).map((s) => [...tagCells(s, s.held), s.reason ?? ""]),
    ),
    "## Unreachable Ruby sources",
    list(sources.flatMap((s) => (s.unreachable ? [`${s.name}: ${code(s.unreachable)}`] : []))),
    "## Unwatched Ruby sources",
    list(sources.flatMap((s) => (s.unwatched ? [`${s.name}: ${s.unwatched}`] : []))),
    "## npm majors",
    outdated instanceof Error
      ? `\`pnpm outdated\` could not be read: ${code(outdated.message)}`
      : table(
          ["Package", "Installed", "Latest"],
          npmMajors(outdated, installed).map((m) => [
            code(m.name),
            m.installed.map(code).join(", "),
            code(m.latest),
          ]),
        ),
    "## Coupled npm pins",
    table(["Package", "Pinned", "Latest", "Follows"], coupled),
    "## Stats parsers copied from trailmap",
    renderParsers(report.parsers),
    "",
  ].join("\n\n");
}

function renderParsers({ repository, commit, moved }: ParserDrift): string {
  if (moved instanceof Error)
    return `The main branch of ${repository} could not be read: ${code(moved.message)}`;
  if (moved.length === 0) return "None.";
  return (
    `${repository}'s main has changed ${moved.map(code).join(", ")} since ${code(commit)}. ` +
    `Copy the files into ${code(COPY)} and record the commit and hashes in its ${code("source.json")}.`
  );
}

const attempt = async <T>(read: () => Promise<T>): Promise<T | Error> => {
  try {
    return await read();
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
};

const GIT_ENV = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_HTTP_LOW_SPEED_LIMIT: "1",
  GIT_HTTP_LOW_SPEED_TIME: "20",
};

export async function run(command: string, args: string[], accepted: number[]): Promise<string> {
  const childProcess = await getChildProcessAsync();
  const [stdout, err, status] = await childProcess.capture3!(
    command,
    { ...env, ...GIT_ENV },
    args,
    "",
    ROOT,
  );
  if (status.error) throw status.error;
  const out = typeof stdout === "string" ? stdout : new TextDecoder().decode(stdout);
  if (status.status !== 0 && (!accepted.includes(status.status ?? -1) || out.trim() === ""))
    throw new Error(err.trim() || `${command} exited ${status.status}`);
  return out;
}

async function remoteTags(url: string): Promise<string[]> {
  const out = await run("git", ["ls-remote", "--tags", "--refs", url], []);
  return [...out.matchAll(/\trefs\/tags\/(\S+)$/gm)].map((m) => m[1]);
}

async function readLock(name: string): Promise<Lock> {
  const { url, ref } = SOURCES.find((s) => s.name === name)!.origin;
  const repository = url.replace("https://github.com/", "").replace(/\.git$/, "");
  const response = await fetch(
    `https://raw.githubusercontent.com/${repository}/${ref}/Gemfile.lock`,
    { signal: AbortSignal.timeout(30_000) },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { label: `${name} ${ref}'s Gemfile.lock`, gems: lockedGems(await response.text()) };
}

export async function collect(): Promise<Report> {
  const tags = new Map<string, string[] | Error>();
  const queue = [...new Set(SOURCES.map((s) => s.origin.url))];
  const worker = async () => {
    while (queue.length > 0) {
      const url = queue.shift()!;
      tags.set(url, await attempt(() => remoteTags(url)));
    }
  };
  const [locks, outdated, installed, all, parsers] = await Promise.all([
    Promise.all(LOCKS.map((name) => attempt(() => readLock(name)))),
    attempt(async (): Promise<Record<string, { latest: string }>> =>
      JSON.parse(await run("pnpm", ["outdated", "-r", "--format", "json"], [1])),
    ),
    installedVersions(),
    manifests(),
    parserDrift(),
    ...Array.from({ length: 16 }, worker),
  ]);
  const read = locks.filter((l): l is Lock => !(l instanceof Error));
  return {
    sources: SOURCES.map((s) => sourceDrift(s, tags.get(s.origin.url)!, read)),
    missingLocks: LOCKS.filter((_, i) => locks[i] instanceof Error),
    outdated,
    installed,
    manifests: all,
    parsers,
  };
}
