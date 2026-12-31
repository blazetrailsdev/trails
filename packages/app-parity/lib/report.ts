import type { FileResult, ItemResult, Kind } from "./app-compare.js";
import { DEFAULT_SURFACES, SURFACES, type Surface } from "./config.js";
import type { GemResult } from "./deps.js";
import type { RailsVersion } from "./rails-version.js";
import type { Readiness } from "./readiness.js";
import {
  LEVELS,
  SUBLEVELS,
  SURFACE_LEVELS,
  disabledFor,
  isPathMatch,
  isSurfaceDisabled,
  levelOf,
  sublevelOf,
  testedLevelOf,
  type AnyExclusion,
  type Level,
  type ResolvedLevels,
  type Sublevel,
} from "./levels.js";
import type { SkippedMethod } from "./unread.js";

export interface ReportItem extends ItemResult {
  level: Level;
  surface: Surface;
  rubyFile: string;
  excluded?: string;
  sublevel?: Sublevel | Level;
}

export interface Totals {
  matched: number;
  total: number;
  excluded: number;
  score: number | null;
  strict: number | null;
}

export interface FileReport extends Totals {
  surface: Surface;
  rubyFile: string;
  tsFile: string | null;
  extra: string[];
}

export interface LevelReport extends Totals {
  disabled?: string;
  unsupported?: string;
  unused: AnyExclusion[];
  unmatched: string[];
  uncalled: string[];
  sublevels?: { [S in Sublevel | Level]?: Totals & { disabled?: string } };
  files: FileReport[];
  items: ReportItem[];
}

const HEADED: readonly (Kind | undefined)[] = [
  "template",
  "partial",
  "layout",
  "helper",
  "migration",
];

export interface Report {
  schemaVersion: 1;
  name: string;
  rails?: RailsVersion;
  surfaces: { [S in Surface]?: Totals };
  levels: { [L in Level]?: LevelReport };
  overall: Totals;
  deps?: GemResult[];
  readiness?: Readiness;
  unread?: string[];
  skippedMethods?: SkippedMethod[];
}

function pct(matched: number, total: number): number | null {
  return total === 0 ? null : (matched * 100) / total;
}

function totalsOf(items: readonly ReportItem[]): Totals {
  const counted = items.filter((i) => i.excluded === undefined);
  const matched = counted.filter((i) => i.status === "matched").length;
  return {
    matched,
    total: counted.length,
    excluded: items.length - counted.length,
    score: pct(matched, counted.length),
    strict: pct(matched, items.length),
  };
}

function isExcludedBy(exclusion: AnyExclusion, rubyFile: string, item: ItemResult): boolean {
  const { path, item: name, setting, route, gem } = exclusion;
  if (route !== undefined) return item.route === route || item.route?.split(" ")[1] === route;
  if (gem !== undefined) return item.gem === gem;
  if (path === undefined) return item.setting === setting;
  return (name === undefined || name === item.name) && isPathMatch(path, rubyFile);
}

function sublevelTotals(
  items: readonly ReportItem[],
  sublevels: readonly (Sublevel | Level)[],
  jobs: Partial<ResolvedLevels["jobs"]> = {},
): NonNullable<LevelReport["sublevels"]> {
  const totals = sublevels.map((sublevel) => {
    const own = totalsOf(items.filter((i) => i.sublevel === sublevel));
    const { disabled } = jobs[sublevel as Sublevel] ?? {};
    return [sublevel, { disabled: disabled?.reason, ...own }];
  });
  return Object.fromEntries(totals);
}

export function buildReport(
  name: string,
  levels: ResolvedLevels,
  surfaces: readonly Surface[],
  results: readonly FileResult[],
): Report {
  const files = results
    .filter((r) => surfaces.includes(r.surface))
    .map((result) => {
      const { rubyFile, surface } = result;
      const level = result.level ?? levelOf(rubyFile, levels);
      const { exclude } = levels[level];
      const disabled = disabledFor(rubyFile, level, levels);
      const sublevel =
        level === "tests" ? testedLevelOf(rubyFile, levels) : sublevelOf(level, rubyFile);
      const items = result.items.map((item): ReportItem => {
        const reason =
          disabled?.reason ?? exclude.find((e) => isExcludedBy(e, rubyFile, item))?.reason;
        return {
          level,
          surface,
          rubyFile,
          ...item,
          ...(sublevel === undefined ? {} : { sublevel }),
          ...(reason === undefined ? {} : { excluded: reason }),
        };
      });
      return { ...result, level, items };
    });
  const items = files.flatMap((f) => f.items);
  const report: Report = {
    schemaVersion: 1,
    name,
    surfaces: {},
    levels: {},
    overall: totalsOf(items),
  };
  for (const surface of surfaces) {
    report.surfaces[surface] = totalsOf(items.filter((i) => i.surface === surface));
  }
  const isPartial = !DEFAULT_SURFACES.every((s) => surfaces.includes(s));
  const covered = new Set<Level>(surfaces.flatMap((s) => SURFACE_LEVELS[s]));
  for (const level of LEVELS) {
    const levelFiles = files.filter((f) => f.level === level);
    if (isPartial && !covered.has(level) && levelFiles.length === 0) continue;
    const levelItems = levelFiles.flatMap((f) => f.items);
    const { disabled, exclude } = levels[level];
    const notes = new Set(levelFiles.flatMap((f) => f.unsupported ?? []));
    const own = results.filter((r) => (r.level ?? levelOf(r.rubyFile, levels)) === level);
    report.levels[level] = {
      ...(disabled ? { disabled: disabled.reason } : {}),
      ...(notes.size === 0 ? {} : { unsupported: [...notes].join(", ") }),
      ...totalsOf(levelItems),
      unused: exclude.filter(
        (e) => !own.some((r) => r.items.some((item) => isExcludedBy(e, r.rubyFile, item))),
      ),
      unmatched: [],
      uncalled: [],
      files: levelFiles.map(({ surface, rubyFile, tsFile, extra, items: fileItems }) => ({
        surface,
        rubyFile,
        tsFile,
        ...totalsOf(fileItems),
        extra,
      })),
      items: levelItems,
    };
    if (level === "jobs" && levelItems.length > 0) {
      report.levels.jobs!.sublevels = sublevelTotals(levelItems, SUBLEVELS, levels.jobs);
    }
    if (level === "tests" && levelItems.length > 0) {
      const tested = LEVELS.filter((l) => levelItems.some((i) => i.sublevel === l));
      report.levels.tests!.sublevels = sublevelTotals(levelItems, tested);
    }
  }
  return report;
}

export const SITES_SHOWN = 5;
export const NAMES_SHOWN = 50;

export function listed(sites: readonly string[], isAll: boolean): string {
  const rest = isAll ? 0 : sites.length - SITES_SHOWN;
  if (rest <= 0) return sites.join(", ");
  return `${sites.slice(0, SITES_SHOWN).join(", ")} and ${rest} more`;
}

export function formatPct(share: number | null): string {
  return share === null ? "n/a" : `${share.toFixed(1)}%`;
}

export function levelLine(name: string, level: Level | Surface, report: LevelReport): string {
  if (report.disabled !== undefined) {
    return `${name} ${level}: disabled (${report.disabled}), ${report.excluded} excluded`;
  }
  const { unsupported } = report;
  if (unsupported && report.items.length === 0) return `${name} ${level}: ${unsupported}`;
  const files = new Map(
    report.files.filter((f) => f.total > 0).map((f) => [f.rubyFile, f.tsFile !== null]),
  );
  const ported = [...files.values()].filter(Boolean).length;
  const counted = report.items.filter((i) => i.excluded === undefined);
  const rest = (["skipped", "blocked", "unresolved"] as const).flatMap((status) => {
    const { length } = counted.filter((i) => i.status === status);
    return length > 0 ? [`${length} of the rest ${status}`] : [];
  });
  const unreadCalls = counted.reduce((n, i) => n + (i.unreadCalls ?? 0), 0);
  const renamed = counted.filter((i) => i.renamed !== undefined).length;
  return [
    `${name} ${level}: ${report.matched}/${report.total} (${formatPct(report.score)})`,
    `${ported}/${files.size} files ported`,
    ...rest,
    ...(unreadCalls > 0
      ? [`${unreadCalls} routing call${unreadCalls === 1 ? "" : "s"} not read`]
      : []),
    ...(renamed > 0 ? [`${renamed} named differently`] : []),
    `${report.excluded} excluded`,
    ...(unsupported === undefined ? [] : [unsupported]),
  ].join(", ");
}

export function sublevelLines({ sublevels, disabled }: LevelReport): string[] {
  if (sublevels === undefined || disabled !== undefined) return [];
  return Object.entries(sublevels).map(([sublevel, totals]) => {
    const { matched, total, score, excluded, disabled: reason } = totals;
    if (reason !== undefined) return `  ${sublevel}: disabled (${reason}), ${excluded} excluded`;
    return `  ${sublevel}: ${matched}/${total} (${formatPct(score)}), ${excluded} excluded`;
  });
}

export function unusedLines(report: LevelReport): string[] {
  return [
    ...report.unmatched.map((glob) => `  path ${glob} matches no file of the Rails app`),
    ...report.uncalled.map((macro) => `  macro ${macro} is called in no class body of this level`),
    ...report.unused.map(({ path, item, setting, route, gem }) => {
      const named = item === undefined ? (path ?? setting ?? route ?? gem) : `${path} ${item}`;
      return `  exclusion ${named} matches no item of this level`;
    }),
  ];
}

export function surfaceLines(report: Report, levels: ResolvedLevels): string[] {
  const lines = SURFACES.flatMap((surface) => {
    const totals = report.surfaces[surface];
    if (totals === undefined || isSurfaceDisabled(surface, levels)) return [];
    const { matched, total, score, excluded } = totals;
    return [`  ${surface}: ${matched}/${total} (${formatPct(score)}), ${excluded} excluded`];
  });
  return [`${report.name} surfaces:`, ...lines];
}

export function overallLine({ name, overall }: Report): string {
  const { matched, total, excluded, score, strict } = overall;
  return `${name} overall: ${matched}/${total} (${formatPct(score)}), ${excluded} excluded, strict ${formatPct(strict)}`;
}

function kindCounts(items: readonly ReportItem[]): string {
  const counts = [...new Set(items.map((i) => i.kind))].map((kind) => {
    const { matched, total } = totalsOf(items.filter((i) => i.kind === kind));
    return `${kind === "class" ? "classes" : `${kind ?? "method"}s`} ${matched}/${total}`;
  });
  return counts.length > 1 ? ` (${counts.join(", ")})` : "";
}

export function drilldown(report: LevelReport, isIncompleteOnly: boolean, isAll = false): string[] {
  const headingOf = (rubyFile: string): Kind | undefined => {
    const kind = report.items.find((i) => i.rubyFile === rubyFile)?.kind;
    return HEADED.includes(kind) ? kind : undefined;
  };
  return [undefined, ...HEADED].flatMap((kind) => {
    const files = report.files.filter((f) => headingOf(f.rubyFile) === kind);
    const lines = fileLines(report, files, isIncompleteOnly, isAll);
    if (kind === undefined || lines.length === 0) return lines;
    const { matched, total } = totalsOf(report.items.filter((i) => i.kind === kind));
    return [`  ${kind}s: ${matched}/${total}`, ...lines];
  });
}

function fileLines(
  report: LevelReport,
  files: FileReport[],
  isIncompleteOnly: boolean,
  isAll: boolean,
): string[] {
  return files.flatMap((file) => {
    const { surface, rubyFile, tsFile, matched, total, excluded, extra } = file;
    if (total + excluded + extra.length === 0) return [];
    const items = report.items.filter((i) => i.rubyFile === rubyFile && i.surface === surface);
    const isOpen = (i: ReportItem) => i.excluded !== undefined || i.status !== "matched";
    const open = items.filter(
      (i) => isOpen(i) || i.renamed !== undefined || (i.presenceOnly && !isIncompleteOnly),
    );
    const views = items.flatMap((i) => {
      const listed = (i.views ?? []).filter((v) => !isIncompleteOnly || v.tsFile === null);
      return listed.map(
        (v) => `      ${i.name} renders ${v.rubyFile} → ${v.tsFile ?? v.items[0].status}`,
      );
    });
    const isComplete = open.length === 0 && extra.length === 0 && views.length === 0;
    if (isIncompleteOnly && isComplete) return [];
    const counts = kindCounts(items);
    const unit = surface === "models" && counts === "" ? " macros" : "";
    const note = excluded > 0 ? `, ${excluded} excluded` : "";
    const shown = isAll || surface !== "tests" ? open.length : NAMES_SHOWN;
    return [
      `  ${rubyFile} → ${tsFile ?? "(no TS file)"}: ${matched}/${total}${unit}${counts}${note}`,
      ...open.slice(0, shown).map((i) => {
        const notes = [
          ...(i.interpolated ? [" [interpolated]"] : []),
          ...(i.detail === undefined ? [] : [` [${i.detail}]`]),
          ...(i.presenceOnly ? [` [by presence only: ${i.presenceOnly.join(", ")}]`] : []),
          ...(i.renamed === undefined ? [] : [` [name: ${i.renamed}]`]),
          ...(["skipped", "unresolved"].includes(i.status) ? [` [${i.status}]`] : []),
          ...(i.blocked ? [` [blocked: trails has no ${i.blocked}]`] : []),
          ...(i.excluded !== undefined ? [` [excluded: ${i.excluded}]`] : []),
        ];
        return `      ${isOpen(i) ? "-" : "~"} ${i.name} (${rubyFile}:${i.line})${notes.join("")}`;
      }),
      ...(open.length > shown ? [`      and ${open.length - shown} more`] : []),
      ...views,
      ...(extra.length > 0
        ? [
            `  ${tsFile ?? rubyFile}: ${extra.length} ${surface === "tests" ? "test(s)" : "item(s)"} with no Rails counterpart`,
          ]
        : []),
      ...extra.map((e) => `      + ${e}`),
    ];
  });
}
