import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { AllMatcher, BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("AllMatcherTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = AllMatcher.instance();
  });

  it("should have no values", () => {
    expect(matcher.values).toHaveLength(0);
  });

  it("should always match", () => {
    for (const value of [null, "parked", "idling"]) {
      expect(matcher.matches(value)).toBeTruthy();
    }
  });

  it("should not filter any values", () => {
    expect(matcher.filter(["parked", "idling"])).toEqual(["parked", "idling"]);
  });

  it("should generate blacklist matcher after subtraction", () => {
    const localMatcher: any = matcher.except(["parked", "idling"]);
    expect(localMatcher).toBeInstanceOf(BlacklistMatcher);
    expect(localMatcher.values).toEqual(["parked", "idling"]);
  });

  it("should have a description", () => {
    expect(matcher.description()).toEqual("all");
  });
});
