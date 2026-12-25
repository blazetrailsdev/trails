import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";
import { AllMatcher } from "@blazetrails/state-machines/matcher";

describe("CallbackByDefaultTest", () => {
  let callback: any;

  beforeEach(() => {
    callback = new Callback("before", () => {});
  });

  it("should have type", () => {
    expect(callback.type).toEqual("before");
  });

  it("should not have a terminator", () => {
    expect(callback.terminator).toBeNull();
  });

  it("should have a branch with all matcher requirements", () => {
    expect(callback.branch.eventRequirement).toEqualRuby(AllMatcher.instance());
    expect(callback.branch.stateRequirements[0].from).toEqualRuby(AllMatcher.instance());
    expect(callback.branch.stateRequirements[0].to).toEqualRuby(AllMatcher.instance());
  });

  it("should not have any known states", () => {
    expect(callback.knownStates).toHaveLength(0);
  });
});
