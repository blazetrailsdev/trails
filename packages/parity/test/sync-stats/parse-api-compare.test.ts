import { describe, expect, it } from "vitest";
import { parseApiCompareFromLogs } from "../../lib/sync-stats/trailmap/parse-api-compare.js";

const currentFormatLog = `
  arel  —  335/442 methods (75.8%)  |  files: 50/80
  Ruby defs: 500  —  own row 442 (88.4%)  |  excluded file 0
  rack-session  —  10/12 methods (83.3%)  |  files: 3/4  |  arity: 9/10 (90%)
  ruby-compat  —  7/7 methods (100%)  |  files: 2/2

  Overall: 352/461 methods (76.4%)
`;

const classesFormatLog = `
  arel  —  40/50 classes/modules (80%)  |  3 misplaced  |  7 missing
  rack-session  —  3/4 classes/modules (75%)  |  0 misplaced  |  1 missing
  ruby-compat  —  2/2 classes/modules (100%)  |  0 misplaced  |  0 missing
`;

const earliestFormatLog = `
  arel: 100% (152/152)
  rack-session: 50% (2/4)
  ruby-compat: 75.5% (3/4)
  SelectManager: 100% (10/10)
`;

const PACKAGES = ["arel", "rack-session", "ruby-compat"];

describe("parseApiCompareFromLogs", () => {
  it("parses hyphenated packages in the methods format", () => {
    const results = parseApiCompareFromLogs(currentFormatLog);

    expect([...results.keys()]).toEqual(PACKAGES);
    expect(results.get("rack-session")).toEqual({
      matched: 10,
      total: 12,
      percent: 83.3,
      misplaced: 0,
      missing: 2,
    });
  });

  it("parses hyphenated packages in the classes/modules format", () => {
    const results = parseApiCompareFromLogs(classesFormatLog);

    expect([...results.keys()]).toEqual(PACKAGES);
    expect(results.get("rack-session")).toEqual({
      matched: 3,
      total: 4,
      percent: 75,
      misplaced: 0,
      missing: 1,
    });
  });

  it("parses hyphenated packages in the earliest format and skips class-level lines", () => {
    const results = parseApiCompareFromLogs(earliestFormatLog);

    expect([...results.keys()]).toEqual(PACKAGES);
    expect(results.get("ruby-compat")).toEqual({
      matched: 3,
      total: 4,
      percent: 75.5,
      misplaced: 0,
      missing: 1,
    });
  });

  it("skips the Overall line and returns nothing for an empty log", () => {
    expect(parseApiCompareFromLogs(currentFormatLog).has("Overall")).toBe(false);
    expect(parseApiCompareFromLogs("").size).toBe(0);
  });
});
