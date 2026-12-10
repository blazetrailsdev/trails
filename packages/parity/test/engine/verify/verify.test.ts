import { describe, expect, it } from "vitest";

import { readFile } from "fs/promises";
import * as path from "path";

import {
  markVerdicts,
  mismatchFindings,
  printedStats,
} from "../../../lib/engine/verify/adapters.js";
import { extractStepLogs } from "../../../lib/sync-stats/extract-step-logs.js";
import { contractValues } from "../../../lib/sync-stats/contract-values.js";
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

function engines(old: GateOutput, next: GateOutput | null, prepared: string[] = []): Engines {
  const run = (o: GateOutput, wallMs: number) => async (): Promise<GateRun> => ({
    ...o,
    wallMs,
    peakRssKb: 2048,
  });
  return {
    old: {
      [GATE]: { command: [GATE], scoped: true, requires: ["parity:api"], adapt: async () => old },
    },
    new: next === null ? {} : { [GATE]: "verify/stub.ts" },
    runOld: run(old, 3000),
    runNew: next === null ? run(BASE, 0) : run(next, 500),
    prepare: async (command) => {
      prepared.push(command);
      return { wallMs: 1000, peakRssKb: 4096 };
    },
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

  it("reports a gate with no old-gate adapter as not-ported", async () => {
    const [diff] = await verify(["parity:api:calls"], null, engines(BASE, BASE));
    expect(diff.status).toBe("not-ported");
  });

  it("runs a gate's required gate once, before it", async () => {
    const prepared: string[] = [];
    await verify([GATE, GATE], "activerecord", engines(BASE, BASE, prepared));
    expect(prepared).toEqual(["parity:api"]);
  });

  it("writes verify.json with the differing ids and both costs", async () => {
    const diffs = await verify([GATE], "activerecord", engines(BASE, { ...BASE, exit: 0 }));
    expect(JSON.parse(verifyJson(diffs))).toEqual([
      {
        gate: GATE,
        status: "differs",
        diffCount: 1,
        differingIds: ["exit"],
        old: { wallMs: 4000, peakRssKb: 4096 },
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

  it("reads a gate's printed stats the way the stats sync reads its CI step", async () => {
    const log = await readFile(
      path.join(import.meta.dirname, "../../sync-stats/fixtures/logs/wide-calls-84317713050.log"),
      "utf-8",
    );
    const steps = extractStepLogs(log);
    const expected = contractValues(log);
    const body = (step: string) => steps.get(step)!.split("\n").slice(1).join("\n");
    const none = {
      steps: [],
      api: {},
      privates: {},
      tests: {},
      calls: null,
      callArgs: null,
      ledger: [],
    };
    const compare = "packages/parity/lib/api-compare/compare.ts";
    expect(printedStats(`${compare} --calls`, body("api_calls"))).toEqual({
      ...none,
      calls: expected.calls,
      callArgs: expected.callArgs,
    });
    expect(printedStats(`${compare} --privates`, body("api_compare_privates"))).toEqual({
      ...none,
      privates: expected.privates,
    });
    expect(printedStats(compare, body("api_compare"))).toEqual({ ...none, api: expected.api });
    expect(
      printedStats("packages/parity/lib/api-compare/compare.ts", "nothing printed"),
    ).toBeNull();
  });

  it("keeps rows that differ only by position or module distinct", () => {
    const row = {
      package: "activerecord",
      rubyFile: "core.rb",
      rubyName: "find",
      tsFile: "core.ts",
      tsName: "find",
    };
    const params = mismatchFindings(
      [
        { ...row, position: 0 },
        { ...row, position: 1 },
      ],
      "parity:api:params",
      "param-name",
      null,
    );
    const blocks = mismatchFindings(
      [
        { ...row, rubyModule: "ActiveRecord::Core" },
        { ...row, rubyModule: "ActiveRecord::Base" },
      ],
      "parity:api:blocks",
      "block-param",
      "activerecord",
    );
    const sameNamed = mismatchFindings(
      [row, { ...row, tsFile: "core/class-methods.ts" }],
      "parity:api:params",
      "param-name",
      null,
    );
    expect(params.map((f) => f.subject)).toEqual(["find#0#core.ts#find", "find#1#core.ts#find"]);
    expect(blocks.map((f) => f.subject)).toEqual([
      "ActiveRecord::Core#find#core.ts#find",
      "ActiveRecord::Base#find#core.ts#find",
    ]);
    expect(new Set(sameNamed.map((f) => f.subject)).size).toBe(2);
  });
});
