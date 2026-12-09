import { afterEach, describe, expect, it, vi } from "vitest";
import { uncomparedInlinedFinding } from "../../lib/api-compare/inlined-bodies.js";
import { compareArms } from "../../lib/api-compare/report-arms.js";
import { attribute, gateRows, skeletonThrowRows } from "../../lib/bump-dry-run/ledger.js";

afterEach(() => vi.restoreAllMocks());

describe("uncomparedInlinedFinding", () => {
  const message = "@inlinedFrom was never compared, no Rails `initialize` paired: x";

  it("throws outside a bump candidate pass", () => {
    expect(() => uncomparedInlinedFinding(message, false)).toThrow(message);
  });

  it("warns and returns on a bump candidate pass", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(uncomparedInlinedFinding(message, true)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(message);
  });
});

describe("skeletonThrowRows", () => {
  const skeleton = {
    package: "activerecord",
    rubyFile: "active_record/core.rb",
    rubyName: "deserialize",
    tsFile: "core.ts",
    tsName: "deserialize",
    ruby: ["if", "throw:ArgumentError"],
    ts: ["if"],
  };
  const armTag = { package: "activerecord", tsFile: "base.ts", tsName: "with", call: "if" };
  const artifact = {
    packages: ["activerecord"],
    skeletons: [skeleton],
    uncomparedArmTags: [armTag],
  };

  it("drops an uncomparedArmTags entry and attributes a missing throw arm", () => {
    const rows = gateRows(artifact);
    expect(rows).toHaveLength(2);
    const gated = skeletonThrowRows(rows, compareArms);
    expect(gated).toEqual([skeleton]);
    const pair = {
      package: "activerecord",
      rubyFile: "active_record/core.rb",
      rubyName: "deserialize",
    };
    const hash = { ...pair, tsFile: "core.ts", tsName: "deserialize", digest: "b" };
    const [row] = attribute(gated, [{ ...pair, kind: "drift", from: "a", to: "b" }], [], [hash]);
    expect(row.attribution).toBe("drift");
  });
});
