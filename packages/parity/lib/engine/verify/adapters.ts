/**
 * Old-gate adapters for the equivalence harness: each turns what an existing
 * gate printed, and the output file it wrote, into the harness's
 * {@link GateOutput}. An adapter only reads; the gate it reads is unchanged.
 *
 * Pure apart from the `readOutput` the caller hands in: no `process`.
 */
import { classifyCompareStep } from "../../sync-stats/classify-compare-step.js";
import { type ContractValues, contractValues } from "../../sync-stats/contract-values.js";
import type { Finding } from "../index/facts.js";
import type { GateOutput, VerdictRow } from "./verify.js";

/** One run of an old gate: its exit code, its stdout and stderr together, and a reader of its output files. */
export interface OldOutput {
  exit: number;
  text: string;
  /** Reads a file under `packages/parity/lib/api-compare/output/`. */
  readOutput(name: string): Promise<string>;
}

export interface OldGate {
  /** The `COMMANDS` key the old gate runs under (`packages/parity/lib/commands.ts`), and its arguments. */
  command: readonly [string, ...string[]];
  /** Whether the gate takes `--package`. */
  scoped: boolean;
  /** Gates whose output files this one reads; each is run first, once per verify. */
  requires: readonly string[];
  adapt(out: OldOutput, scope: string | null): Promise<GateOutput>;
}

const MARK_LINE = /^\s+([+-]) (\S+)\s+(.+?): mark \d+ → current \d+$/;
const LEDGER_HEADER = /STALE signature ledger row\(s\)/;
const LEDGER_LINE = /^\s+- (\S+) (\S+)$/;

/**
 * The verdicts an only-shrink mark gate prints (`param-name-mark.ts`'s
 * `staleMarkFailure` and the GREW list beside it): `+ pkg dim: mark → current`
 * is over, `- pkg dim: …` is stale, and a row under a "STALE signature ledger
 * row(s)" header is a ledger row the port has converged.
 */
export function markVerdicts(text: string): VerdictRow[] {
  const rows: VerdictRow[] = [];
  let inLedger = false;
  for (const line of text.split("\n")) {
    if (LEDGER_HEADER.test(line)) {
      inLedger = true;
      continue;
    }
    const mark = MARK_LINE.exec(line);
    if (mark) {
      rows.push({ id: `${mark[2]}|${mark[3]}`, verdict: mark[1] === "+" ? "over" : "stale" });
      continue;
    }
    const ledger = inLedger ? LEDGER_LINE.exec(line) : null;
    if (ledger) rows.push({ id: `${ledger[1]}|${ledger[2]}`, verdict: "converged" });
    else inLedger = false;
  }
  return rows;
}

interface MismatchRow {
  package: string;
  rubyFile: string;
  rubyName: string;
  rubyModule?: string;
  position?: number;
  tsFile: string;
  tsName: string;
}

/**
 * One finding per artifact row. The subject keeps every field that tells two
 * rows apart: param-name rows differ by `position` and block-param rows by
 * `rubyModule`, and a param-name row carries no module, so two same-named
 * methods in one Ruby file differ only by their TS side (`api-compare/compare.ts`,
 * where each artifact is written).
 */
export function mismatchFindings(
  rows: readonly MismatchRow[],
  gate: string,
  kind: string,
  scope: string | null,
): Finding[] {
  return rows
    .filter((row) => scope === null || row.package === scope)
    .map((row) => ({
      gate,
      package: row.package,
      file: row.rubyFile,
      subject: [row.rubyModule, row.rubyName, row.position, row.tsFile, row.tsName]
        .filter((part) => part !== undefined)
        .join("#"),
      kind,
      line: null,
      message: "",
    }));
}

/**
 * The stats contract's reading of a gate's printed output, or null when it
 * carries no stats line. The contract reads CI job logs, which split steps on
 * a `##[group]Run <command>` header, so the output is given the header its CI
 * step carries. Only the values the sync reads from that step are kept: a
 * step's text alone would otherwise feed the whole-log fallbacks.
 */
export function printedStats(command: string, text: string): ContractValues | null {
  const all = contractValues(`##[group]Run ${command}\n${text}\n##[group]end\n`);
  const step = classifyCompareStep(command);
  const values: ContractValues = {
    steps: [],
    api: step === "api_compare" ? all.api : {},
    privates: step === "api_compare_privates" ? all.privates : {},
    tests: step === "test_compare" ? all.tests : {},
    calls: step === "api_calls" ? all.calls : null,
    callArgs: step === "api_calls" ? all.callArgs : null,
    ledger: [],
  };
  const empty =
    Object.keys(values.api).length === 0 &&
    Object.keys(values.privates).length === 0 &&
    Object.keys(values.tests).length === 0 &&
    values.calls === null &&
    values.callArgs === null &&
    values.ledger.length === 0;
  return empty ? null : values;
}

function statsGate(command: readonly [string, ...string[]], step: string): OldGate {
  return {
    command,
    scoped: true,
    requires: [],
    async adapt(out) {
      return { findings: [], verdicts: [], exit: out.exit, stats: printedStats(step, out.text) };
    },
  };
}

function mismatchGate(command: string, file: string, kind: string): OldGate {
  return {
    command: [command],
    scoped: true,
    requires: ["parity:api"],
    async adapt(out, scope) {
      const artifact = JSON.parse(await out.readOutput(file)) as { mismatches: MismatchRow[] };
      return {
        findings: mismatchFindings(artifact.mismatches, command, kind, scope),
        verdicts: markVerdicts(out.text),
        exit: out.exit,
        stats: null,
      };
    },
  };
}

/** Keyed by the CI step's own command, so a stats gate reads as the step the stats sync parses. */
export const OLD_GATES: Readonly<Record<string, OldGate>> = {
  "parity:api": statsGate(["parity:api"], "packages/parity/lib/api-compare/compare.ts"),
  "parity:api --privates": statsGate(
    ["parity:api", "--privates"],
    "packages/parity/lib/api-compare/compare.ts --privates",
  ),
  "parity:api --calls": statsGate(
    ["parity:api", "--calls"],
    "packages/parity/lib/api-compare/compare.ts --calls",
  ),
  "parity:test": statsGate(["parity:test"], "packages/parity/lib/test-compare/compare.ts"),
  "parity:api:params": mismatchGate(
    "parity:api:params",
    "param-name-mismatches.json",
    "param-name",
  ),
  "parity:api:blocks": mismatchGate(
    "parity:api:blocks",
    "block-param-mismatches.json",
    "block-param",
  ),
};
