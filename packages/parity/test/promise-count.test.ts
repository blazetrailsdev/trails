import parityConfig from "../../../parity.config.js";
import { readPackageMarks } from "../lib/api-compare/baseline-json.js";
import { describe, expect, it } from "vitest";

import {
  MARK_GATE,
  packageMajor,
  ruleMajor,
  RULES,
  changesEveryPackage,
  exceedances,
  isScoped,
  lintJobs,
  localScope,
  packageOf,
  raisedMarks,
  tally,
  tightened,
} from "../lib/promise-count.js";

const [FLOAT, CTOR, SWALLOW, MAYBE, MISUSED] = RULES;

describe("promise-count gate", () => {
  it("keys a file by its package", () => {
    expect(packageOf("packages/rack/lib/a.ts")).toBe("rack");
    expect(packageOf("scripts/ci/a.ts")).toBe("scripts");
    expect(packageOf("eslint/a.mjs")).toBeNull();
  });

  it("tallies the gated rules only", () => {
    const counts = tally([
      { file: "packages/rack/lib/a.ts", ruleIds: [FLOAT, FLOAT, "other", null] },
      { file: "packages/rake/lib/b.ts", ruleIds: [CTOR, SWALLOW, MAYBE, MISUSED] },
    ]);
    expect(counts).toEqual({
      [FLOAT]: { rack: 2 },
      [CTOR]: { rake: 1 },
      [SWALLOW]: { rake: 1 },
      [MAYBE]: { rake: 1 },
      [MISUSED]: { rake: 1 },
    });
  });

  it("passes at the mark and fails one over, holding an unmarked package at 0", () => {
    const mark = { [FLOAT]: { rack: 2 }, [CTOR]: {} };
    expect(exceedances(mark, { [FLOAT]: { rack: 2 }, [CTOR]: {} })).toEqual([]);
    expect(exceedances(mark, { [FLOAT]: { rack: 3 }, [CTOR]: {} })).toHaveLength(1);
    expect(exceedances(mark, { [FLOAT]: {}, [CTOR]: { rake: 1 } })).toHaveLength(1);
  });

  it("tightens a linted package down and never up", () => {
    const mark = {
      [FLOAT]: { rack: 2, rake: 5 },
      [CTOR]: { rake: 1 },
      [SWALLOW]: {},
      [MAYBE]: {},
      [MISUSED]: {},
    };
    const current = { [FLOAT]: { rack: 9, rake: 3 }, [CTOR]: {}, [SWALLOW]: {}, [MAYBE]: {} };
    expect(tightened(mark, current, ["rack", "rake"])).toEqual({
      [FLOAT]: { rack: 2, rake: 3 },
      [CTOR]: {},
      [SWALLOW]: {},
      [MAYBE]: {},
      [MISUSED]: {},
    });
    expect(tightened(mark, current, ["rack"])).toEqual(mark);
  });

  it("fails a mark raised above the base, an unmarked base package counting 0", () => {
    const base = { [FLOAT]: { rack: 2 }, [CTOR]: {} };
    expect(raisedMarks(base, { [FLOAT]: { rack: 1 }, [CTOR]: {} })).toEqual([]);
    expect(raisedMarks(base, { [FLOAT]: { rack: 3 }, [CTOR]: {} })).toHaveLength(1);
    expect(raisedMarks(base, { [FLOAT]: { rack: 2 }, [CTOR]: { rake: 1 } })).toHaveLength(1);
    expect(raisedMarks(base, { [FLOAT]: { rack: 2 }, [CTOR]: {}, [SWALLOW]: { rack: 4 } })).toEqual(
      [],
    );
  });

  it("re-measures every package when a rule, the config or a tsconfig changes", () => {
    for (const file of [
      "packages/parity/eslint/constructor-creates-no-promise.mjs",
      "eslint.config.mjs",
      "packages/parity/lib/promise-count.ts",
      "packages/rack/parity/promise-count-mark.json",
      "parity/promise-count-mark.json",
      "packages/rack/tsconfig.json",
    ]) {
      expect(changesEveryPackage(file)).toBe(true);
    }
    expect(changesEveryPackage("packages/rack/lib/a.ts")).toBe(false);
  });

  it("commits a mark for each gated rule", async () => {
    const mark = ruleMajor(await readPackageMarks<Record<string, number>>(MARK_GATE, parityConfig));
    expect(Object.keys(mark).sort()).toEqual([...RULES].sort());
    for (const row of Object.values(
      await readPackageMarks<Record<string, number>>(MARK_GATE, parityConfig),
    ))
      expect(Object.keys(row).every((rule) => (RULES as readonly string[]).includes(rule))).toBe(
        true,
      );
  });

  it("reads and writes the mark package-major", () => {
    const mark = ruleMajor({ a: { [RULES[0]]: 2 }, b: { [RULES[1]]: 1 } });
    expect(mark[RULES[0]]).toEqual({ a: 2 });
    expect(mark[RULES[2]]).toEqual({});
    expect(packageMajor(mark)).toEqual({ a: { [RULES[0]]: 2 }, b: { [RULES[1]]: 1 } });
  });

  it("is scoped only when no argument picks the packages", () => {
    expect(isScoped([])).toBe(true);
    for (const args of [["--all"], ["--tighten"], ["thor"], ["--only", "thor"], ["--changed", "x"]])
      expect(isScoped(args)).toBe(false);
  });

  it("lints the changed packages locally, naming the files CI lints them all for", () => {
    const files = [
      "packages/thor/tsconfig.json",
      "packages/thor/lib/a.ts",
      "packages/gone/lib/a.ts",
      "scripts/a.ts",
      "eslint.config.mjs",
    ];
    expect(localScope(files, ["rack", "scripts", "thor"])).toEqual({
      packages: ["scripts", "thor"],
      widening: ["packages/thor/tsconfig.json", "eslint.config.mjs"],
    });
  });

  it("bounds the pool by the cores and the free memory", () => {
    const gb = 2 ** 30;
    expect(lintJobs(24, 45 * gb)).toBe(8);
    expect(lintJobs(24, 16 * gb)).toBe(5);
    expect(lintJobs(24, 2 * gb)).toBe(1);
    expect(lintJobs(4, 14 * gb)).toBe(1);
  });
});
