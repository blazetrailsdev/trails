import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MatcherHelpers } from "@blazetrails/state-machines/matcher-helpers";
import { LoopbackMatcher } from "@blazetrails/state-machines/matcher";

describe("MatcherHelpersSameTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = MatcherHelpers.same;
  });

  it("should build a loopback matcher", () => {
    expect(matcher).toEqualRuby(LoopbackMatcher.instance());
  });
});
