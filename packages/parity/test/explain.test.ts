import { mkdtemp, readFile, rm, writeFile } from "fs/promises";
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

const owner = (name: string, file: string, line: number, includes: string[] = []) => ({
  ...{ file, includes, instanceMethods: [{ name, file, line }], classMethods: [] },
});
const ConnectionPool = owner("with", "connection_pool.rb", 108);
const Wrapper = owner("with", "connection_pool/wrapper.rb", 3);
const API = {
  packages: { "connection-pool": { classes: { ConnectionPool, Wrapper }, modules: {} } },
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
    const [finding] = await explainFinding(words, dir);
    expect(finding.ruby).toEqual([expect.stringMatching(/\/connection_pool\.rb:108$/)]);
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

  it("prints both signatures of an arity finding, in a package params does not gate", async () => {
    const row = { rubyFile: "connection_pool.rb", rubyName: "with", tsName: "with" };
    const signatures = { tsFile: "connection-pool.ts", rubySig: "(a, b)", tsSig: "(a)" };
    const mismatches = [{ package: "chat", ...row, ...signatures }];
    await artifact("arity-mismatches.json", { mismatches });
    const [finding] = await explainFinding(["arity", "chat", "connection-pool.ts", "with"], dir);
    expect(finding.finding).toBe("takes (a), not (a, b)");
    expect(finding.state).toEqual({ in: "new", mark: 0, current: 1 });
  });

  it("reads the class or mixed-in module of the finding, and only it", async () => {
    const modules = { C: owner("x", "commands.rb", 1, ["T"]), "C::T": owner("multi", "t.rb", 23) };
    const redis = { classes: { D: owner("multi", "distributed.rb", 1499) }, modules };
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
    expect(found.ruby).toEqual([expect.stringMatching(/entry\.rb:7$/)]);
    expect(found.ts).toBe("packages/solid-cache/lib/entry.ts");
  });

  describe("where two classes of migration.rb share a method", () => {
    const words = (gate: string) => [gate, "activerecord", "migration.ts", "initialize"];
    const pair = (over: object) => ({
      package: "activerecord",
      ...{ rubyFile: "migration.rb", tsFile: "migration.ts" },
      ...{ rubyName: "initialize", tsName: "constructor", ...over },
    });
    const placed = (finding: { ruby: string[]; ts: string }) => [
      ...finding.ruby.map((at) => at.replace(/^.*\//, "")),
      finding.ts.replace(/^.*\//, ""),
    ];
    let error: string;
    let migrator: string;

    beforeEach(async () => {
      const classes = {
        "ActiveRecord::MigrationError": owner("initialize", "migration.rb", 11),
        "ActiveRecord::Migrator": owner("initialize", "migration.rb", 1430),
      };
      const packages = { activerecord: { classes, modules: {} } };
      await artifact("rails-api.json", { packages });
      const source = path.join(import.meta.dirname, "../../activerecord/lib/migration.ts");
      const lines = (await readFile(source, "utf8")).split("\n");
      const constructorOf = (name: string) => {
        const opens = lines.findIndex((l) => l.startsWith(`export class ${name} `));
        return `migration.ts:${lines.findIndex((l, i) => i > opens && l.startsWith("  constructor(")) + 1}`;
      };
      [error, migrator] = ["MigrationError", "Migrator"].map(constructorOf);
      expect(error).not.toBe(migrator);
    });

    it("prints one result per class for a call both omit", async () => {
      const mismatches = [
        pair({ tsClass: "MigrationError", missing: ["never_called → neverCalled"] }),
        pair({ tsClass: "Migrator", missing: ["never_called → neverCalled", "other_call"] }),
      ];
      await artifact("call-mismatches.json", { mismatches });
      const found = await explainFinding(words("calls"), dir);
      expect(found.map((f) => [f.finding, ...placed(f)])).toEqual([
        ["omits never_called", "migration.rb:11", error],
        ["omits never_called", "migration.rb:1430", migrator],
        ["omits other_call", "migration.rb:1430", migrator],
      ]);
    });

    it("matches a calls:args finding to each class's pair by the Ruby arguments too", async () => {
      const at = (name: string, rubyArgs: string[], tsArgs: string[]) =>
        pair({
          call: "check",
          class: "shape",
          rubyModule: `ActiveRecord::${name}`,
          rubyArgs,
          tsArgs,
        });
      const mismatches = [
        at("MigrationError", ["ref:a"], ["ref:b"]),
        at("Migrator", ["ref:a"], []),
        at("Migrator", ["ref:c"], ["ref:d"]),
      ];
      await artifact("call-arg-mismatches.json", { mismatches });
      const found = await explainFinding(words("calls:args"), dir);
      expect(found.map((f) => [f.finding, ...placed(f)])).toEqual([
        ["passes check (ref:b), not (ref:a)", "migration.rb:11", error],
        ["passes check (), not (ref:a)", "migration.rb:1430", migrator],
        ["passes check (ref:d), not (ref:c)", "migration.rb:1430", migrator],
      ]);
    });

    it("places an arms:throws finding by the class of its skeleton", async () => {
      const skeleton = { ruby: ["if", "throw"], ts: ["if"], tsOwner: "Migrator" };
      const skeletons = [pair({ ...skeleton, rubyOwner: "ActiveRecord::Migrator" })];
      await artifact("call-skeletons.json", { skeletons });
      const found = await explainFinding(words("arms:throws"), dir);
      expect(found.map(placed)).toEqual([["migration.rb:1430", migrator]]);
    });
  });

  it("refuses a gate it does not cover instead of searching for the words", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await main(["parents", "activerecord", "base.ts", "save"])).toBe(2);
    expect(error.mock.calls.join()).toContain("calls | calls:args | calls:ruby-compat");
    error.mockRestore();
    expect(gateName("parity:api:extra:gate")).toBe("extra");
  });

  it("holds a counted row while its count is within the mark", () => {
    const held = (current: number) =>
      renderState(markState("block-param", "connection-pool", 2, current));
    const file = "packages/connection-pool/parity/block-param-mark.json";
    expect(held(2)).toBe(`in a mark: ${file} allows 2, 2 measured`);
    expect(held(3)).toBe("new: the mark allows 2, 3 measured");
  });
});
