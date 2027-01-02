import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";

import {
  type BumpReport,
  reportFileName,
  reportsDir,
} from "../../packages/parity/lib/bump-dry-run/report.js";
import { code, type SourceDrift, type Step, STEPS, table } from "./drift.js";
import { ROOT } from "./workspace.js";

/** Dry runs per week, from Monday in UTC (RFC 0284, "Dry run"). */
export const LIMIT = 5;

export interface DryRun {
  source: string;
  from: string;
  to: string;
}

/** One dry run's outcome; a run that failed has no report, and its `url` leads to the log. */
export interface Result extends DryRun {
  url: string;
  report: BumpReport | null;
  /** The day a workflow run made it; absent on a committed report. */
  ran?: string;
}

export interface Plan {
  run: DryRun[];
  waiting: DryRun[];
  /** The runs that already have a report. */
  reported: Result[];
}

const same = (a: DryRun, b: DryRun) => a.source === b.source && a.from === b.from && a.to === b.to;

/**
 * This week's dry runs: every newer tag that is not held and has no report,
 * smallest step first. One that failed before goes last, so it cannot keep
 * the others waiting.
 */
export function planDryRuns(
  sources: readonly SourceDrift[],
  known: readonly Result[],
  today: Temporal.PlainDate,
): Plan {
  const reported: Result[] = [];
  const pending: (DryRun & { step: Step; failed: boolean })[] = [];
  for (const { name, ref, available } of sources)
    for (const { tag, step } of available) {
      const dryRun = { source: name, from: ref, to: tag };
      const results = known.filter((result) => same(result, dryRun));
      const done = results.find(({ report }) => report !== null);
      if (done) reported.push(done);
      else pending.push({ ...dryRun, step, failed: results.length > 0 });
    }
  const queue = pending
    .sort(
      (a, b) =>
        Number(a.failed) - Number(b.failed) || STEPS.indexOf(a.step) - STEPS.indexOf(b.step),
    )
    .map(({ source, from, to }) => ({ source, from, to }));
  const monday = today.subtract({ days: today.dayOfWeek - 1 }).toString();
  const spent = known.filter(({ ran }) => ran !== undefined && ran >= monday).length;
  const left = Math.max(LIMIT - spent, 0);
  return { run: queue.slice(0, left), waiting: queue.slice(left), reported };
}

const FIXED = 200;
const PER_SEED_ROW = 10;
const PER_RED_GATE = 20;
const PER_TEST = 12;

const seedRows = (report: BumpReport) => report.seed.reduce((sum, { rows }) => sum + rows, 0);
const redGates = (report: BumpReport) => report.gates.filter((g) => g.candidate === "red").length;

/**
 * The lines a one-PR bump would change: the port of upstream's own diff, each
 * seed row's re-pin and each red gate's fix. Against the lines each PR changed
 * outside `*.lock.json` and the generated locales, it gives 964 for zeitwerk
 * v2.7.3 (trails#10621, 1,028), 2,550 for zeitwerk v2.8.1 (trails#11429, 2,194)
 * and 213 for devise-i18n v1.16.1 (trails#11819, 773). The last is 3.6 times
 * too low: the bump's views and tests are outside the lib path a report
 * measures. `labelOf` calls that one empty, so it does not test the weights.
 */
export function estimatedLines(report: BumpReport): number {
  return report.packages.reduce(
    (sum, p) =>
      sum +
      (p.linesAdded ?? 0) +
      (p.linesRemoved ?? 0) +
      PER_TEST * ((p.testsAdded ?? 0) + (p.testsRemoved ?? 0) + (p.testsChanged ?? 0)),
    FIXED + PER_SEED_ROW * seedRows(report) + PER_RED_GATE * redGates(report),
  );
}

/**
 * RFC 0284, "Which reports flip without a burn-down RFC", against the PR ceiling
 * agents work to (`pr_max_loc` in the tasks repo's `config/limits.json`). A
 * report that measured no package cannot show that its reds fit one PR, so it is
 * a ledger.
 */
export function labelOf(report: BumpReport, ceiling: number): "empty" | "one PR" | "ledger" {
  if (seedRows(report) === 0 && redGates(report) === 0) return "empty";
  return report.packages.length > 0 && estimatedLines(report) <= ceiling ? "one PR" : "ledger";
}

/** The "Dry runs" section: `results` are this workflow run's, at `runUrl`. */
export function renderDryRuns(
  plan: Plan,
  results: readonly Result[],
  runUrl: string,
  ceiling: number,
): string {
  const ran = plan.run.map(
    (dryRun): Result =>
      results.find((result) => same(result, dryRun)) ?? { ...dryRun, url: runUrl, report: null },
  );
  const cells = ({ source, from, to }: DryRun) => [source, code(from), code(to)];
  const rows = [...ran, ...plan.reported].map((result) => {
    const { report, url } = result;
    return report === null
      ? [...cells(result), "**failed**", "", "", `[log](${url || runUrl})`]
      : [
          ...cells(result),
          labelOf(report, ceiling),
          String(seedRows(report)),
          String(redGates(report)),
          `[${report.date}](${url || runUrl})`,
        ];
  });
  return [
    "## Dry runs",
    "_empty_: no seed row and no red gate. _one PR_: the estimated change fits the PR ceiling. _ledger_: it does not. The label is a size estimate and starts nothing.",
    table(["Source", "Pinned", "Tag", "Label", "Seed rows", "Red gates", "Report"], rows),
    "## Waiting for a dry run",
    table(["Source", "Pinned", "Tag"], plan.waiting.map(cells)),
    "",
  ].join("\n\n");
}

/** The reports committed for the sources' newer tags. */
export async function committedResults(sources: readonly SourceDrift[]): Promise<Result[]> {
  const results: Result[] = [];
  for (const { name, ref, available } of sources) {
    const dir = reportsDir(name);
    const files = await getFs().readdir!(getPath().join(ROOT, dir)).catch(() => [] as string[]);
    for (const { tag } of available) {
      const run = { source: name, from: { ref }, to: { ref: tag }, date: "*" };
      const [prefix] = reportFileName(run).split("*");
      const file = files
        .filter((f) => f.startsWith(prefix) && f.endsWith(".json"))
        .sort()
        .at(-1);
      if (file === undefined) continue;
      const text = await getFs().readFile(getPath().join(ROOT, dir, file), "utf-8");
      const url = `https://github.com/blazetrailsdev/trails/blob/main/${dir}/${file}`;
      const report = JSON.parse(text) as BumpReport;
      results.push({ source: name, from: ref, to: tag, url, report });
    }
  }
  return results;
}
