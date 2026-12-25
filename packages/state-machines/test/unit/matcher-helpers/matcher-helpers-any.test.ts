import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MatcherHelpers } from "@blazetrails/state-machines/matcher-helpers";
import { AllMatcher } from "@blazetrails/state-machines/matcher";

describe("MatcherHelpersAnyTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = MatcherHelpers.any;
  });

  it("should build an all matcher", () => {
    expect(matcher).toEqualRuby(AllMatcher.instance());
  });
});
