import { describe, expect, it } from "vitest";

import {
  cluster,
  compareArms,
  compareShortCircuits,
  filterRows,
  parseFilter,
  controlArms,
  shortCircuitOps,
  renderReport,
  spliceHelperSkeletons,
  renderSample,
  sampleRows,
  type ArmMismatch,
  type SkeletonRow,
} from "../../lib/api-compare/report-arms.js";

function row(ruby: string[], ts: string[]): SkeletonRow {
  return {
    package: "activerecord",
    rubyFile: "active_record/connection_adapters/sqlite3_adapter.rb",
    rubyName: "translate_exception",
    tsFile: "connection-adapters/sqlite3-adapter.ts",
    tsName: "translateException",
    ruby,
    ts,
  };
}

describe("controlArms", () => {
  it("keeps the four control tokens and drops every call and constructor reach", () => {
    expect(
      controlArms(["ref:each", "if", "new:Relation", "loop", "ref:save", "try", "throw"]),
    ).toEqual(["if", "loop", "try", "throw"]);
  });
});

describe("controlArms rescue", () => {
  it("keeps a rescue clause arm alongside the try it hangs off", () => {
    expect(controlArms(["try", "ref:save", "rescue", "rescue", "throw"])).toEqual([
      "try",
      "rescue",
      "rescue",
      "throw",
    ]);
  });
});

describe("raise-class verdict", () => {
  it("keeps a class-bearing throw as an arm, class intact", () => {
    expect(controlArms(["throw:RecordNotSaved", "if"])).toEqual(["throw:RecordNotSaved", "if"]);
  });

  it("agrees when the port raises the same class", () => {
    expect(compareArms(row(["throw:RecordNotSaved"], ["throw:RecordNotSaved"]))).toBeUndefined();
  });

  it("reports raise-class when only the class differs", () => {
    const verdict = compareArms(row(["if", "throw:RecordNotSaved"], ["if", "throw:Error"]))!;
    expect(verdict.kind).toBe("raise-class");
    expect(verdict.raiseClasses).toEqual(["RecordNotSaved -> Error"]);
    expect(cluster(verdict)).toBe("raise-class");
  });

  it("stays a count row when an arm is missing outright", () => {
    const verdict = compareArms(row(["if", "throw:RecordNotSaved"], ["if"]))!;
    expect(verdict.kind).toBe("count");
    expect(verdict.missing).toEqual(["throw"]);
  });

  it("says nothing when one side names no class", () => {
    expect(compareArms(row(["throw:RecordNotSaved"], ["throw"]))).toBeUndefined();
  });
});

describe("spliceHelperSkeletons", () => {
  it("replaces a same-file reach with that helper's own skeleton, in place", () => {
    expect(
      spliceHelperSkeletons(["ref:a", "ref:helper", "throw"], { helper: ["if", "ref:b"] }),
    ).toEqual(["ref:a", "if", "ref:b", "throw"]);
  });

  it("leaves a reach that resolves to nothing alone, and splices every occurrence", () => {
    expect(
      spliceHelperSkeletons(["ref:helper", "ref:elsewhere", "ref:helper"], { helper: ["if"] }),
    ).toEqual(["if", "ref:elsewhere", "if"]);
  });

  it("does not resolve the spliced skeleton's own reaches", () => {
    expect(spliceHelperSkeletons(["ref:a"], { a: ["ref:b"], b: ["if"] })).toEqual(["ref:b"]);
  });
});

describe("compareArms", () => {
  it("reads an arm the port moved into a same-file helper as no mismatch", () => {
    const delegating = {
      ...row(["if", "ref:save"], ["ref:helper"]),
      tsHelpers: { helper: ["if"] },
    };

    expect(compareArms(delegating)).toBeUndefined();
    expect(compareArms(row(["if", "ref:save"], ["ref:helper"]))?.missing).toEqual(["if"]);
  });

  it("never lets a helper's own arms raise a flag the two bodies did not raise", () => {
    const caller = {
      ...row(["ref:helper"], ["ref:helper"]),
      rubyHelpers: { helper: [] },
      tsHelpers: { helper: ["if"] },
    };

    expect(compareArms(caller)).toBeUndefined();
  });

  it("reports the body's OWN arms when the splice does not discharge the flag", () => {
    const caller = {
      ...row(["if", "ref:helper"], ["ref:helper"]),
      rubyHelpers: { helper: [] },
      tsHelpers: { helper: ["throw"] },
    };

    expect(compareArms(caller)?.missing).toEqual(["if"]);
    expect(compareArms(caller)?.invented).toEqual([]);
  });

  it("reads an arm Rails keeps in a same-file helper against the port's inline one", () => {
    const delegating = {
      ...row(["ref:helper"], ["if", "ref:save"]),
      rubyHelpers: { helper: ["if"] },
    };

    expect(compareArms(delegating)).toBeUndefined();
    expect(compareArms(row(["ref:helper"], ["if", "ref:save"]))?.invented).toEqual(["if"]);
  });

  it("returns undefined when the two projections agree exactly", () => {
    expect(
      compareArms(row(["if", "ref:save", "throw"], ["ref:load", "if", "throw"])),
    ).toBeUndefined();
  });

  it("ignores the interleaved reaches, so an extracted helper is not a mismatch", () => {
    expect(
      compareArms(row(["if", "ref:a", "ref:b", "ref:c"], ["if", "ref:helper"])),
    ).toBeUndefined();
  });

  it("reports a missing arm as a count verdict", () => {
    const mismatch = compareArms(row(["if", "if", "throw"], ["if", "throw"]));

    expect(mismatch?.kind).toBe("count");
    expect(mismatch?.missing).toEqual(["if"]);
    expect(mismatch?.invented).toEqual([]);
    expect(cluster(mismatch!)).toBe("missing-arm");
  });

  it("reports an invented arm as a count verdict", () => {
    const mismatch = compareArms(row(["if"], ["if", "throw"]));

    expect(mismatch?.missing).toEqual([]);
    expect(mismatch?.invented).toEqual(["throw"]);
    expect(cluster(mismatch!)).toBe("invented-arm");
  });

  it("reports a swapped arm as one missing and one invented, never as an order verdict", () => {
    const mismatch = compareArms(row(["if", "loop"], ["if", "try"]));

    expect(mismatch?.kind).toBe("count");
    expect(mismatch?.missing).toEqual(["loop"]);
    expect(mismatch?.invented).toEqual(["try"]);
    expect(cluster(mismatch!)).toBe("missing-arm + invented-arm");
  });

  it("reports the same arms in a different sequence as an order verdict", () => {
    const mismatch = compareArms(row(["throw", "if"], ["if", "throw"]));

    expect(mismatch?.kind).toBe("order");
    expect(mismatch?.missing).toEqual([]);
    expect(mismatch?.invented).toEqual([]);
    expect(cluster(mismatch!)).toBe("arm-order");
  });

  it("does not read a reordered call reach as a reordered arm", () => {
    expect(compareArms(row(["if", "ref:a", "ref:b"], ["if", "ref:b", "ref:a"]))).toBeUndefined();
  });
});

describe("shortCircuitOps", () => {
  it("keeps the two short-circuit tokens and drops the arms and reaches", () => {
    expect(shortCircuitOps(["if", "or", "ref:save", "and", "loop", "or"])).toEqual([
      "or",
      "and",
      "or",
    ]);
  });

  it("is projected separately from the arms, so a `??` fallback is not an arm", () => {
    expect(controlArms(["ref:cached", "or", "ref:build"])).toEqual([]);
    expect(compareArms(row(["ref:cached"], ["ref:cached", "or", "ref:build"]))).toBeUndefined();
  });
});

describe("compareShortCircuits", () => {
  it("reports a dropped `||` guard the arm verdicts no longer see", () => {
    const mismatch = compareShortCircuits(row(["or", "ref:save"], ["ref:save"]))!;
    expect(mismatch.missing).toEqual(["or"]);
    expect(mismatch.invented).toEqual([]);
  });

  it("reports an invented `&&`", () => {
    expect(compareShortCircuits(row(["ref:save"], ["and", "ref:save"]))!.invented).toEqual(["and"]);
  });

  it("says nothing when the two projections agree as multisets", () => {
    expect(compareShortCircuits(row(["or", "and"], ["and", "or"]))).toBeUndefined();
  });
});

describe("renderReport", () => {
  it("counts every compared pair and groups the mismatches by package, file and verdict", () => {
    const report = renderReport(
      {
        packages: ["activerecord"],
        skeletons: [
          row(["if", "throw"], ["if", "throw"]),
          row(["if", "if", "throw"], ["if", "throw"]),
          row(["throw", "if"], ["if", "throw"]),
        ],
      },
      20,
    );

    expect(report).toContain("2 mismatched pair(s) across 1 file(s), 3 pair(s) compared");
    expect(report).toContain("report-only, nothing gates on this (RFC 0113)");
    expect(report).toContain("count");
    expect(report).toContain("order");
    expect(report).toContain("activerecord/connection-adapters/sqlite3-adapter.ts");
  });

  it("reports the short-circuit projection in its own section", () => {
    const report = renderReport(
      {
        packages: ["activerecord"],
        skeletons: [row(["or", "ref:save"], ["ref:save"])],
      },
      20,
    );

    expect(report).toContain("0 mismatched pair(s)");
    expect(report).toContain("short-circuit projection: 1 mismatched pair(s)");
    expect(report).toContain("Short-circuit mismatches");
    expect(report).toContain("-or");
  });

  it("names each writer no set accessor was compared for, with the reason", () => {
    const report = renderReport(
      {
        packages: ["activerecord"],
        skeletons: [],
        unpairedWriters: [
          {
            package: "activerecord",
            rubyFile: "core.rb",
            rubyName: "x=",
            rubyModule: "Core",
            tsFile: "core.ts",
            tsName: "x",
            reason: "the accessor has no body",
          },
        ],
      },
      20,
    );

    expect(report).toContain("activerecord/core.rb Core#x= -> core.ts: the accessor has no body");
  });
});

function named(tsName: string, ruby: string[], ts: string[]): SkeletonRow {
  return { ...row(ruby, ts), tsName };
}

describe("sampleRows", () => {
  const rows = ["a", "b", "c", "d", "e", "f"].map((name) =>
    compareArms(named(name, ["if"], ["if", "if"]))!,
  );

  it("draws the same rows for the same seed", () => {
    const names = (drawn: ArmMismatch[]): string[] => drawn.map((r) => r.tsName);

    expect(names(sampleRows(rows, 3, 113))).toEqual(names(sampleRows(rows, 3, 113)));
  });

  it("draws different rows for a different seed", () => {
    expect(sampleRows(rows, 3, 113).map((r) => r.tsName)).not.toEqual(
      sampleRows(rows, 3, 7).map((r) => r.tsName),
    );
  });

  it("draws without replacement, and stops at the population size", () => {
    const drawn = sampleRows(rows, 99, 113);

    expect(drawn).toHaveLength(rows.length);
    expect(new Set(drawn.map((r) => r.tsName)).size).toBe(rows.length);
  });
});

describe("renderSample", () => {
  it("states the size, the population and the seed, and prints both skeletons", () => {
    const sample = renderSample(
      {
        packages: ["activerecord"],
        skeletons: [named("translateException", ["if"], ["if", "throw"])],
      },
      1,
      113,
    );

    expect(sample).toContain("1 of 1 mismatched pair(s), seed 113");
    expect(sample).toContain("ruby active_record/connection_adapters/sqlite3_adapter.rb");
    expect(sample).toContain("ruby-skeleton if");
    expect(sample).toContain("ts-skeleton   if throw");
  });
});

function inPackage(pkg: string, ruby: string[], ts: string[]): SkeletonRow {
  return { ...row(ruby, ts), package: pkg };
}

describe("filterRows", () => {
  const rows = [
    compareArms(row(["if", "throw"], ["if"]))!,
    compareArms(row(["if"], ["if", "throw"]))!,
    compareArms(inPackage("arel", ["if"], ["if", "if"]))!,
  ];

  it("keeps only the rows that drop an arm under the missing direction", () => {
    expect(filterRows(rows, { direction: "missing" })).toEqual([rows[0]]);
  });

  it("keeps only the rows that invent an arm under the invented direction", () => {
    expect(filterRows(rows, { direction: "invented" })).toEqual([rows[1], rows[2]]);
  });

  it("restricts the population to one package", () => {
    expect(filterRows(rows, { package: "arel" })).toEqual([rows[2]]);
  });

  it("restricts the population to one token, on whichever side the direction names", () => {
    expect(filterRows(rows, { token: "throw" })).toEqual([rows[0], rows[1]]);
    expect(filterRows(rows, { direction: "missing", token: "throw" })).toEqual([rows[0]]);
    expect(filterRows(rows, { direction: "invented", token: "throw" })).toEqual([rows[1]]);
    expect(filterRows(rows, { direction: "invented", token: "if" })).toEqual([rows[2]]);
  });
});

describe("renderSample with a stratum", () => {
  const artifact = {
    packages: ["activerecord", "arel"],
    skeletons: [
      { ...named("dropsAnArm", ["if", "throw"], ["if"]) },
      { ...named("inventsAnArm", ["if"], ["if", "if"]), package: "arel" },
    ],
  };

  it("draws only from the named package and names the stratum in the header", () => {
    const sample = renderSample(artifact, 5, 113, { package: "arel", direction: "invented" });

    expect(sample).toContain(
      "1 of 1 mismatched pair(s), seed 113, invented direction, package arel",
    );
    expect(sample).toContain("inventsAnArm");
    expect(sample).not.toContain("dropsAnArm");
  });
});

describe("renderReport strata", () => {
  const artifact = {
    packages: ["activerecord", "arel"],
    skeletons: [
      named("dropsAnArm", ["if", "throw"], ["if"]),
      named("swapsAnArm", ["if", "throw"], ["if", "loop"]),
      { ...named("inventsAnArm", ["if"], ["if", "if"]), package: "arel" },
    ],
  };

  it("tallies the missing-only rows by package", () => {
    const report = renderReport(artifact, 20);

    expect(report).toContain("Missing-only rows by package (1)");
    expect(report).toMatch(/Missing-only rows by package \(1\)\n\s+activerecord\s+1/);
  });

  it("prints a token table per package", () => {
    const report = renderReport(artifact, 20);

    expect(report).toContain("Arm tokens — activerecord (2 row(s))");
    expect(report).toContain("Arm tokens — arel (1 row(s))");
    expect(report).toMatch(/token\s+missing\s+invented\s+rows-missing\s+rows-invented/);
    expect(report).toMatch(/\n\s+throw\s+2\s+0\s+2\s+0/);
  });

  it("restricts every tally to the named package", () => {
    const report = renderReport(artifact, 20, { package: "arel" });

    expect(report).toContain("1 mismatched pair(s) across 1 file(s), 1 pair(s) compared");
    expect(report).toContain("Arm tokens — arel");
    expect(report).not.toContain("Arm tokens — activerecord");
  });
});

describe("parseFilter", () => {
  it("reads both flags, and leaves them unset when neither is passed", () => {
    expect(parseFilter(["--report"])).toEqual({});
    expect(parseFilter(["--report", "--direction=missing", "--package=arel"])).toEqual({
      direction: "missing",
      package: "arel",
    });
    expect(parseFilter(["--report", "--token=throw"])).toEqual({ token: "throw" });
  });

  it("rejects a token that is not a control arm", () => {
    expect(() => parseFilter(["--token=or"])).toThrow(
      "--token takes one of if, loop, rescue, throw, try.",
    );
  });

  it("rejects a direction that is neither side of the difference", () => {
    expect(() => parseFilter(["--direction=both"])).toThrow(
      "--direction takes `missing` or `invented`.",
    );
  });
});
