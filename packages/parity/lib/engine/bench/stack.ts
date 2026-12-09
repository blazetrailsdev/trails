/**
 * The existing gate stack as data, and the arithmetic over its measurements
 * (RFC 0285, `parity-baseline-wall-time-and-memory`).
 *
 * Nothing here names a gate. The full stack is read out of the
 * `rails-comparison` job in `.github/workflows/ci.yml` and the scoped stack is
 * captured from `scripts/ci/scoped-comparison.sh` as it runs (bench.ts), so a
 * gate added to either is measured without an edit here.
 *
 * Pure: no I/O, no `process`.
 */
import { parse } from "yaml";

export interface Task {
  id: string;
  after: string[];
  command: string;
}

export interface Step {
  name: string;
  run: string;
  /** The step's literal `env:` entries; one set from a `${{ }}` expression is left out. */
  env: Record<string, string>;
}

export type Cache = "cold" | "warm";

/** One gate in one run. `exit` is null for a task skipped because a dependency failed. */
export interface GateSample {
  id: string;
  wallMs: number;
  peakRssKb: number;
  exit: number | null;
}

export interface RunSample {
  scope: string;
  cache: Cache;
  loadAverage: number;
  gates: GateSample[];
}

export interface GateMedian {
  wallMs: number;
  peakRssKb: number;
  exit: number | null;
}

export interface Machine {
  cpu: string;
  cores: number;
  memoryGb: number;
  os: string;
}

export interface Baseline {
  stack: string;
  commit: string;
  node: string;
  machine: Machine;
  date: string;
  reps: number;
  loadAverage: { min: number; max: number };
  scopes: Record<string, Partial<Record<Cache, Record<string, GateMedian>>>>;
}

const SPEC_LINE = /^([\w.-]+)(?:\s+after\s+([\w.,-]+))?:\s+(.+)$/;

/** `scripts/ci/bg-gates.mjs`'s spec format: one `ID [after DEP,DEP]: COMMAND` per line. */
export function parseSpec(text: string): Task[] {
  const tasks: Task[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const match = SPEC_LINE.exec(line);
    if (!match) throw new Error(`bench: unparseable spec line: ${line}`);
    tasks.push({ id: match[1], after: match[2] ? match[2].split(",") : [], command: match[3] });
  }
  return tasks;
}

interface Workflow {
  jobs: Record<
    string,
    { steps: { name?: string; run?: string; env?: Record<string, string> }[] } | undefined
  >;
}

/** Every step of `job` that has a `run:`, in order. An unnamed step is named by its command. */
export function workflowSteps(workflow: string, job: string): Step[] {
  const steps = (parse(workflow) as Workflow).jobs[job]?.steps;
  if (!steps) throw new Error(`bench: no job ${job} in the workflow`);
  return steps.flatMap(({ name, run, env = {} }) =>
    run === undefined
      ? []
      : [
          {
            name: name ?? run.trimEnd(),
            run: run.trimEnd(),
            env: Object.fromEntries(
              Object.entries(env)
                .map(([k, v]) => [k, String(v)])
                .filter(([, v]) => !v.includes("${{")),
            ),
          },
        ],
  );
}

export const CI_JOB = "rails-comparison";

/** The step that writes the inputs the Ruby extractors read; the stack starts here. */
export const CI_FIRST_STEP = "Ruby extraction inputs";

const BG_GATES = /^node scripts\/ci\/bg-gates\.mjs (wait|summary)\b[^&|;]*$/;

/**
 * The full job's steps from {@link CI_FIRST_STEP} on. A step that only waits
 * on background tasks is dropped, since each task is a row of its own. A
 * `git fetch` becomes `true`: it is network time, and `--depth` would make the
 * checkout every worktree shares shallow.
 */
export function ciStack(workflow: string): Step[] {
  const steps = workflowSteps(workflow, CI_JOB);
  const first = steps.findIndex((step) => step.name === CI_FIRST_STEP);
  if (first < 0) throw new Error(`bench: ${CI_JOB} has no step named ${CI_FIRST_STEP}`);
  return steps
    .slice(first)
    .map((step) => ({ ...step, run: step.run.replace(/\bgit fetch\b[^\n]*/g, "true") }))
    .filter((step) => !step.run.split("\n").every((l) => l.trim() === "" || BG_GATES.test(l)));
}

export function isStartStep(step: Step): boolean {
  return step.run.includes("bg-gates.mjs start");
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Per-gate medians of every (scope, cache) cell, gates in first-seen order.
 * A rep that skipped the gate is left out; `exit` is the first non-zero exit
 * of any rep, and null only where no rep ran the gate.
 */
export function medians(runs: RunSample[]): Baseline["scopes"] {
  const scopes: Baseline["scopes"] = {};
  for (const run of runs) {
    const cell = ((scopes[run.scope] ??= {})[run.cache] ??= {});
    for (const gate of run.gates) {
      if (Object.hasOwn(cell, gate.id)) continue;
      const samples = runs
        .filter((r) => r.scope === run.scope && r.cache === run.cache)
        .flatMap((r) => r.gates.filter((g) => g.id === gate.id));
      const ran = samples.filter((s) => s.exit !== null);
      cell[gate.id] =
        ran.length === 0
          ? { wallMs: 0, peakRssKb: 0, exit: null }
          : {
              wallMs: Math.round(median(ran.map((s) => s.wallMs))),
              peakRssKb: Math.round(median(ran.map((s) => s.peakRssKb))),
              exit: ran.find((s) => s.exit !== 0)?.exit ?? 0,
            };
    }
  }
  return scopes;
}

/** A cell's sum of wall time and its largest peak RSS: one serial pass of the stack. */
export function total(cell: Record<string, GateMedian>): { wallMs: number; peakRssKb: number } {
  const gates = Object.values(cell);
  return {
    wallMs: gates.reduce((sum, g) => sum + g.wallMs, 0),
    peakRssKb: gates.reduce((max, g) => Math.max(max, g.peakRssKb), 0),
  };
}

const seconds = (ms: number | undefined) => (ms === undefined ? "-" : `${(ms / 1000).toFixed(1)}s`);
const megabytes = (kb: number | undefined) =>
  kb === undefined ? "-" : `${Math.round(kb / 1024)}M`;

/** Old against new, one table per (scope, cache) cell the new measurement holds. */
export function compareTable(old: Baseline, current: Baseline): string {
  const out: string[] = [];
  for (const [scope, caches] of Object.entries(current.scopes)) {
    for (const [cache, cell] of Object.entries(caches)) {
      const before = old.scopes[scope]?.[cache as Cache] ?? {};
      const ids = [...new Set([...Object.keys(before), ...Object.keys(cell)])];
      const width = Math.max(4, ...ids.map((id) => id.length)) + 2;
      const row = (id: string, a: Partial<GateMedian>, b: Partial<GateMedian>) =>
        id.padEnd(width) +
        [seconds(a.wallMs), seconds(b.wallMs), megabytes(a.peakRssKb), megabytes(b.peakRssKb)]
          .map((value) => value.padStart(10))
          .join("");
      out.push(`${scope} (${cache})`);
      out.push(
        "gate".padEnd(width) +
          ["old wall", "new wall", "old rss", "new rss"].map((h) => h.padStart(10)).join(""),
      );
      for (const id of ids) out.push(row(id, before[id] ?? {}, cell[id] ?? {}));
      out.push(row("total", total(before), total(cell)), "");
    }
  }
  return out.join("\n");
}
