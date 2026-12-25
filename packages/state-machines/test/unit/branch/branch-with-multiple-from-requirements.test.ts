import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { BlacklistMatcher, WhitelistMatcher } from "@blazetrails/state-machines/matcher";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithImplicitFromRequirementMatcherTest", () => {
  let matcher: any;
  let branch: any;

  beforeEach(() => {
    matcher = new BlacklistMatcher("parked");
    branch = new Branch({ from: matcher, to: "idling" });
  });

  it("should not convert from to whitelist matcher", () => {
    expect(branch.stateRequirements[0].from).toEqualRuby(matcher);
  });

  it("should convert to to whitelist matcher", () => {
    expect(branch.stateRequirements[0].to).toBeInstanceOf(WhitelistMatcher);
  });
});
