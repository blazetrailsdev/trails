/**
 * The ending of a failed `parity:changed`: per unit, each gate that failed, its
 * first failing rows and the command that reruns it, so `tail` shows the cause.
 */
import { existsSync, readFileSync } from "fs";
import * as path from "path";

export interface GateFailure {
  gate: string;
  rows: string[];
  /** The failing rows left out of `rows`. */
  more: number;
  rerun: string;
}

export interface UnitFailures {
  unit: string;
  failures: GateFailure[];
  /** The gates that did not run because one before them failed. */
  skipped: number;
}

/** One unit's gates as `comparison.ts` left them; `passed` names those that exited 0. */
export type GateRun = Omit<UnitFailures, "unit"> & { passed: string[] };

const MAX_ROWS = 5;
const MAX_WIDTH = 200;

const RAISED = /^(?:\w*[Ee]rror(?: \[[^\]]+\])?:|✗) /;
const BULLET = /^\s+(?:[+~-] |(?:unreceipted|receipt-on-convergeable|stale-receipt) {2})\S/;
const ESLINT = /^\s+\d+:\d+\s+error\s/;
const LOCATED = /^\s*(?:parity:\S+: )?\S+\.(?:ts|mts|mjs|rb|json|md|yml)(?:[:#(]\S*)?(?:\s|$)/;
const NOISE =
  /^\s+at |^parity:changed: [^:]+$|^\s+~ \S+ {2}mark \d+ -> \d+$|^\[bg-gates\]|^post-compare gates failed|: FAILED \(exit \d+\) in /;

/**
 * The failing rows of a gate's output, the first form it holds of: a raised
 * error and its message, `+` / `-` / `~` rows and call-args naming rows with the
 * lines nested under them, ESLint errors under their file, lines that open with
 * a source file, and the last lines printed.
 */
export function failingRows(output: string): string[] {
  const lines = output.split("\n").filter((l) => l.trim() !== "" && !NOISE.test(l));
  const raised = lines.findIndex((l) => RAISED.test(l));
  if (raised >= 0) return lines.slice(raised);
  let depth = Infinity;
  const bullets = lines.filter((l) => {
    const indent = l.search(/\S/);
    if (BULLET.test(l)) depth = indent;
    else if (indent <= depth) depth = Infinity;
    return depth !== Infinity;
  });
  if (bullets.length > 0) return bullets;
  let file = "";
  const errors: string[] = [];
  for (const line of lines) {
    if (/^\S/.test(line)) file = line;
    else if (ESLINT.test(line)) errors.push(`${file}:${line.trim()}`);
  }
  if (errors.length > 0) return errors;
  const located = lines.filter((l) => LOCATED.test(l));
  return located.length > 0 ? located : lines.slice(-MAX_ROWS);
}

/** `all` keeps every row, at its whole width. */
export function gateFailure(gate: string, output: string, rerun: string, all = false): GateFailure {
  const rows = failingRows(output).map((row) => row.trim());
  if (all) return { gate, rows, more: 0, rerun };
  return {
    gate,
    rows: rows
      .slice(0, MAX_ROWS)
      .map((row) => (row.length > MAX_WIDTH ? `${row.slice(0, MAX_WIDTH)}…` : row)),
    more: Math.max(0, rows.length - MAX_ROWS),
    rerun,
  };
}

function postCompareFailures(output: string): [script: string, output: string][] {
  return output
    .split(/^(?=--- \S+ ---$)/m)
    .map((part): [string, string] => [/^--- (\S+) ---$/m.exec(part)?.[1] ?? "", part])
    .filter(([script, part]) => script !== "" && part.includes(`\n${script}: FAILED (exit `));
}

/** What the `parity comparison` run in `dir` left of `unit`'s gates, or of the whole stack's. */
export function gateFailures(dir: string, unit: string | null, all = false): GateRun {
  const out: GateRun = { failures: [], skipped: 0, passed: [] };
  const spec = path.join(dir, "spec.json");
  if (!existsSync(spec)) return out;
  const rerun = (gate: string): string =>
    `pnpm exec parity comparison ${unit === null ? "" : `--package ${unit} `}--only=${gate}`;
  for (const { id } of JSON.parse(readFileSync(spec, "utf8")) as { id: string }[]) {
    const file = path.join(dir, `${id}.status`);
    if (!existsSync(file)) {
      out.failures.push(gateFailure(id, "did not finish", rerun(id)));
      continue;
    }
    const status = JSON.parse(readFileSync(file, "utf8")) as { code: number; skipped?: string };
    if (status.skipped !== undefined) out.skipped++;
    else if (status.code === 0) out.passed.push(id);
    if (status.skipped !== undefined || status.code === 0) continue;
    const output = readFileSync(path.join(dir, `${id}.log`), "utf8");
    const parts = id === "post-compare" ? postCompareFailures(output) : [];
    for (const [script, part] of parts) {
      const gate = `${id}/${script}`;
      out.failures.push(gateFailure(gate, part, rerun(gate), all));
    }
    if (parts.length === 0) out.failures.push(gateFailure(id, output, rerun(id), all));
  }
  return out;
}

/** The last lines of a failed run, the names of every failed gate the very last. */
export function renderSummary(units: readonly UnitFailures[], log: string): string {
  const lines: string[] = [];
  const names: string[] = [];
  for (const { unit, failures, skipped } of units) {
    for (const { gate, rows, more, rerun } of failures) {
      lines.push(`${unit}: ${gate} failed${more > 0 ? ` (${more} more row(s) in the log)` : ""}`);
      lines.push(...rows.map((row) => `    ${row}`), `  rerun: ${rerun}`);
    }
    if (skipped > 0) lines.push(`${unit}: ${skipped} gate(s) skipped, an earlier one failed`);
    names.push(`${unit} (${failures.map((f) => f.gate).join(", ")})`);
  }
  lines.push(`parity:changed: full output in ${log}`);
  lines.push(`parity:changed: FAILED for ${names.join(", ")}`);
  return lines.join("\n");
}
