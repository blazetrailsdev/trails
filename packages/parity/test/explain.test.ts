import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import * as path from "path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { explainFinding, gateName, main, markState, renderState } from "../lib/explain.js";
import {
  BASELINE_DIRS,
  FIX as CALLS_FIX,
  loadSplitBaseline,
} from "../lib/api-compare/lint-call-mismatches.js";
import { rowsOfKind } from "../lib/api-compare/call-mismatch-baseline.js";
import { FIX as BLOCKS_FIX } from "../lib/api-compare/lint-block-params.js";

const API = {
  packages: {
    "connection-pool": {
      classes: {
        ConnectionPool: {
          instanceMethods: [{ name: "with", file: "connection_pool.rb", line: 108 }],
          classMethods: [{ name: "with", file: "connection_pool/wrapper.rb", line: 3 }],
        },
      },
      modules: {},
    },
  },
};

describe("parity explain <gate> <package> <ts file> <name>", () => {
  let dir: string;
  const artifact = (name: string, data: unknown) =>
    writeFile(path.join(dir, name), JSON.stringify(data));

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "parity-explain-"));
    await artifact("rails-api.json", API);
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("prints both locations, a new state and the gate's fix for a finding past its mark", async () => {
    const row = { rubyFile: "connection_pool.rb", rubyName: "with", tsName: "with" };
    const mismatches = [{ package: "connection-pool", ...row }];
    await artifact("block-param-mismatches.json", { mismatches });
    const words = ["parity:api:blocks", "connection-pool", "lib/connection-pool.ts", "with"];
    const [finding, ...rest] = await explainFinding(words, dir);
    expect(rest).toEqual([]);
    expect(finding.ruby).toEqual([
      expect.stringMatching(/^vendor\/connection_pool\/v[\d.]+\/lib\/connection_pool\.rb:108$/),
    ]);
    expect(finding.ts).toMatch(/^packages\/connection-pool\/lib\/connection-pool\.ts:[1-9]\d*$/);
    expect(finding.state).toEqual({ in: "new", mark: 0, current: 1 });
    expect(finding.fix).toBe(BLOCKS_FIX.trim());
    expect(await explainFinding([...words.slice(0, 3), "size"], dir)).toEqual([]);
  });

  it("gives a baselined call its row's reason, and an unbaselined one as new", async () => {
    const [held] = rowsOfKind(await loadSplitBaseline(BASELINE_DIRS), "calls");
    const { package: pkg, tsFile, rubyName, call } = held;
    const mismatch = { package: pkg, tsFile, rubyName, missing: [call, "never_called"] };
    await artifact("call-mismatches.json", { mismatches: [mismatch] });
    const found = await explainFinding(["calls", pkg, tsFile, rubyName], dir);
    expect(found.map((f) => f.state)).toEqual([
      { in: "baseline", reason: held.reason },
      { in: "new" },
    ]);
    expect(found[0].fix).toBe(CALLS_FIX.trim());
  });

  it("reads the class or mixed-in module of the finding, under app/ too, and only it", async () => {
    const owner = (name: string, file: string, line: number, includes: string[] = []) => ({
      ...{ file, includes, instanceMethods: [{ name, file, line }], classMethods: [] },
    });
    const redis = {
      classes: { "Redis::Distributed": owner("multi", "distributed.rb", 1499) },
      modules: {
        "Redis::Commands": owner("x", "commands.rb", 1, ["T"]),
        "Redis::Commands::T": owner("multi", "t.rb", 23),
      },
    };
    const classes = { Entry: owner("size", "entry.rb", 7), Other: owner("size", "entry.rb", 9) };
    const packages = { redis, "solid-cache": { classes, modules: {} } };
    await artifact("rails-api.json", { packages });
    const row = {
      package: "redis",
      rubyFile: "commands.rb",
      rubyName: "multi",
      tsFile: "redis.ts",
    };
    const size = { rubyName: "size", tsName: "size", rubyFile: "entry.rb", rubyModule: "Entry" };
    const mismatches = [row, { package: "solid-cache", ...size }];
    await artifact("block-param-mismatches.json", { mismatches });
    const [mixed] = await explainFinding(["blocks", "redis", "redis.ts", "multi"], dir);
    expect(mixed.ruby).toEqual([expect.stringMatching(/\/t\.rb:23$/)]);
    const [found] = await explainFinding(["blocks", "solid-cache", "entry.ts", "size"], dir);
    expect(found.ruby).toEqual([expect.stringMatching(/app\/models\/solid_cache\/entry\.rb:7$/)]);
    expect(found.ts).toBe("packages/solid-cache/lib/entry.ts");
  });

  it("refuses a gate it does not cover instead of searching for the words", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await main(["parents", "activerecord", "base.ts", "save"])).toBe(2);
    expect(error.mock.calls.join()).toContain("calls | calls:args | calls:ruby-compat");
    error.mockRestore();
  });

  it("holds a counted row while its count is within the mark", () => {
    const within = markState("block-param", "connection-pool", 2, 2);
    expect(renderState(within)).toBe(
      "in a mark: packages/connection-pool/parity/block-param-mark.json allows 2, 2 measured",
    );
    expect(renderState(markState("block-param", "connection-pool", 2, 3))).toBe(
      "new: the mark allows 2, 3 measured",
    );
  });

  it("takes a gate by any of its command names", () => {
    expect(gateName("parity:api:calls:args")).toBe("calls:args");
    expect(gateName("calls:args")).toBe("calls:args");
    expect(gateName("parity:api:extra:gate")).toBe("extra");
  });
});
