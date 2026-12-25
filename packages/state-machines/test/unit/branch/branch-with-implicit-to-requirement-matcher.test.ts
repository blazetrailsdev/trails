import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { BlacklistMatcher, WhitelistMatcher } from "@blazetrails/state-machines/matcher";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithImplicitToRequirementMatcherTest", () => {
  let matcher: any;
  let branch: any;

  beforeEach(() => {
    matcher = new BlacklistMatcher("idling");
    branch = new Branch({ parked: matcher });
  });

  it("should convert from to whitelist matcher", () => {
    expect(branch.stateRequirements[0].from).toBeInstanceOf(WhitelistMatcher);
  });

  it("should not convert to to whitelist matcher", () => {
    expect(branch.stateRequirements[0].to).toEqualRuby(matcher);
  });
});
