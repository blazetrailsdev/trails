import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MatcherHelpers } from "@blazetrails/state-machines/matcher-helpers";
import { AllMatcher } from "@blazetrails/state-machines/matcher";

describe("MatcherHelpersAllTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = MatcherHelpers.all;
  });

  it("should build an all matcher", () => {
    expect(matcher).toEqualRuby(AllMatcher.instance());
  });
});
