import { describe, expect, it } from "vitest";

import { markVerdicts } from "../../../lib/engine/verify/adapters.js";
import { type Engines, parseArgs, verify } from "../../../lib/engine/verify/run.js";
import {
  type GateOutput,
  type GateRun,
  renderVerify,
  verifyJson,
} from "../../../lib/engine/verify/verify.js";
import type { Finding } from "../../../lib/engine/index/facts.js";
import type { ContractValues } from "../../../lib/sync-stats/contract-values.js";

const GATE = "parity:api:params";

function finding(subject: string): Finding {
  return {
    gate: GATE,
    package: "activerecord",
    file: "activerecord/lib/active_record/core.rb",
    subject,
    kind: "param-name",
    line: null,
    message: "",
  };
}

function stats(matched: number): ContractValues {
  return {
    steps: [],
    api: { activerecord: { matched, total: 10, percent: matched * 10, misplaced: 0, missing: 0 } },
    privates: {},
    tests: {},
    calls: null,
    callArgs: null,
    ledger: [],
  };
}

const BASE: GateOutput = {
  findings: [finding("find"), finding("where")],
  verdicts: [{ id: "activerecord|total", verdict: "stale" }],
  exit: 1,
  stats: stats(7),
};

function engines(old: GateOutput, next: GateOutput | null): Engines {
  const run = (o: GateOutput, wallMs: number) => async (): Promise<GateRun> => ({
    ...o,
    wallMs,
    peakRssKb: 2048,
  });
  return {
    old: { [GATE]: { command: GATE, scoped: true, adapt: async () => old } },
    new: next === null ? {} : { [GATE]: { run: async () => next } },
    runOld: run(old, 3000),
    runNew: next === null ? run(BASE, 0) : run(next, 500),
  };
}

describe("equivalence harness", () => {
  it("reports equal when old and new agree", async () => {
    const [diff] = await verify([GATE], null, engines(BASE, { ...BASE }));
    expect(diff.status).toBe("equal");
    expect(diff.diffCount).toBe(0);
  });

  it("diffs the finding set by stable id", async () => {
    const next = { ...BASE, findings: [finding("find"), finding("joins")] };
    const [diff] = await verify([GATE], null, engines(BASE, next));
    expect(diff.status).toBe("differs");
    expect(diff.findings.onlyOld).toEqual([
      "parity:api:params|activerecord|activerecord/lib/active_record/core.rb|where|param-name",
    ]);
    expect(diff.findings.onlyNew).toEqual([
      "parity:api:params|activerecord|activerecord/lib/active_record/core.rb|joins|param-name",
    ]);
    expect(diff.diffCount).toBe(2);
  });

  it("diffs the mark and baseline verdicts", async () => {
    const next: GateOutput = {
      ...BASE,
      verdicts: [
        { id: "activerecord|total", verdict: "over" },
        { id: "activerecord|core.rb:find", verdict: "converged" },
      ],
    };
    const [diff] = await verify([GATE], null, engines(BASE, next));
    expect(diff.verdicts).toEqual([
      { id: "activerecord|core.rb:find", old: null, new: "converged" },
      { id: "activerecord|total", old: "stale", new: "over" },
    ]);
  });

  it("diffs the exit code", async () => {
    const [diff] = await verify([GATE], null, engines(BASE, { ...BASE, exit: 0 }));
    expect(diff.status).toBe("differs");
    expect(diff.differingIds).toEqual(["exit"]);
    expect(diff.exit).toEqual({ old: 1, new: 0 });
  });

  it("diffs the stats contract values", async () => {
    const [diff] = await verify([GATE], null, engines(BASE, { ...BASE, stats: stats(8) }));
    expect(diff.stats).toEqual([
      { path: "api.activerecord.matched", old: 7, new: 8 },
      { path: "api.activerecord.percent", old: 70, new: 80 },
    ]);
  });

  it("reports a gate with no new implementation as not-ported, not a pass", async () => {
    const [diff] = await verify([GATE], null, engines(BASE, null));
    expect(diff.status).toBe("not-ported");
    expect(renderVerify([diff])).toContain("0 equal");
  });

  it("writes verify.json with the differing ids and both costs", async () => {
    const diffs = await verify([GATE], "activerecord", engines(BASE, { ...BASE, exit: 0 }));
    expect(JSON.parse(verifyJson(diffs))).toEqual([
      {
        gate: GATE,
        status: "differs",
        diffCount: 1,
        differingIds: ["exit"],
        old: { wallMs: 3000, peakRssKb: 2048 },
        new: { wallMs: 500, peakRssKb: 2048 },
      },
    ]);
  });

  it("parses the verb, gates and --package", () => {
    expect(parseArgs(["verify", "api:params", "--package", "activerecord"])).toMatchObject({
      gates: ["parity:api:params"],
      scope: "activerecord",
    });
    expect(() => parseArgs(["check"])).toThrow(/usage/);
  });
});

describe("old-gate adapters", () => {
  it("reads over, stale and converged verdicts from a mark gate's output", () => {
    const text = [
      "param-name gate: 1 dimension(s) GREW past the committed mark.",
      "  + activerecord  total: mark 3 → current 4",
      "param-name gate: 1 STALE mark dimension(s) above the current measurement.",
      "  - activemodel  lib/active_model/api.rb: mark 2 → current 1",
      "param-name gate: 1 STALE signature ledger row(s): the port's signature now agrees.",
      "  - activerecord activerecord/lib/active_record/core.rb:find",
    ].join("\n");
    expect(markVerdicts(text)).toEqual([
      { id: "activerecord|total", verdict: "over" },
      { id: "activemodel|lib/active_model/api.rb", verdict: "stale" },
      { id: "activerecord|activerecord/lib/active_record/core.rb:find", verdict: "converged" },
    ]);
  });
});
