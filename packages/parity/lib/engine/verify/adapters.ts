/**
 * Old-gate adapters for the equivalence harness: each turns what an existing
 * gate printed, and the output file it wrote, into the harness's
 * {@link GateOutput}. An adapter only reads; the gate it reads is unchanged.
 *
 * Pure apart from the `readOutput` the caller hands in: no `process`.
 */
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
  /** The `COMMANDS` key the old gate runs under (`packages/parity/lib/commands.ts`). */
  command: string;
  /** Whether the gate takes `--package`. */
  scoped: boolean;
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

interface MismatchArtifact {
  mismatches: { package: string; rubyFile: string; rubyName: string }[];
}

async function mismatchFindings(
  out: OldOutput,
  file: string,
  gate: string,
  kind: string,
  scope: string | null,
): Promise<Finding[]> {
  const artifact = JSON.parse(await out.readOutput(file)) as MismatchArtifact;
  return artifact.mismatches
    .filter((row) => scope === null || row.package === scope)
    .map((row) => ({
      gate,
      package: row.package,
      file: row.rubyFile,
      subject: row.rubyName,
      kind,
      line: null,
      message: "",
    }));
}

/** The stats contract's reading of a gate's printed output, or null when it carries no stats line. */
export function printedStats(text: string): ContractValues | null {
  const values = contractValues(text);
  const empty =
    Object.keys(values.api).length === 0 &&
    Object.keys(values.privates).length === 0 &&
    Object.keys(values.tests).length === 0 &&
    values.calls === null &&
    values.callArgs === null &&
    values.ledger.length === 0;
  return empty ? null : values;
}

export const OLD_GATES: Readonly<Record<string, OldGate>> = {
  "parity:api": {
    command: "parity:api",
    scoped: true,
    async adapt(out) {
      return { findings: [], verdicts: [], exit: out.exit, stats: printedStats(out.text) };
    },
  },
  "parity:test": {
    command: "parity:test",
    scoped: true,
    async adapt(out) {
      return { findings: [], verdicts: [], exit: out.exit, stats: printedStats(out.text) };
    },
  },
  "parity:api:params": {
    command: "parity:api:params",
    scoped: true,
    async adapt(out, scope) {
      return {
        findings: await mismatchFindings(
          out,
          "param-name-mismatches.json",
          "parity:api:params",
          "param-name",
          scope,
        ),
        verdicts: markVerdicts(out.text),
        exit: out.exit,
        stats: null,
      };
    },
  },
  "parity:api:blocks": {
    command: "parity:api:blocks",
    scoped: true,
    async adapt(out, scope) {
      return {
        findings: await mismatchFindings(
          out,
          "block-param-mismatches.json",
          "parity:api:blocks",
          "block-param",
          scope,
        ),
        verdicts: markVerdicts(out.text),
        exit: out.exit,
        stats: null,
      };
    },
  },
};
