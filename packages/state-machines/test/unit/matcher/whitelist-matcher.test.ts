import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("WhitelistMatcherTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = new WhitelistMatcher(["parked", "idling"]);
  });

  it("should have values", () => {
    expect(matcher.values).toEqual(["parked", "idling"]);
  });

  it("should filter unknown values", () => {
    expect(matcher.filter(["parked", "idling", "first_gear"])).toEqual(["parked", "idling"]);
  });

  it("should match known values", () => {
    expect(matcher.matches("parked")).toBeTruthy();
  });

  it("should not match unknown values", () => {
    expect(matcher.matches("first_gear")).toBeFalsy();
  });

  it("should have a description", () => {
    expect(matcher.description()).toEqual("[:parked, :idling]");
    const localMatcher: any = new WhitelistMatcher(["parked"]);
    expect(localMatcher.description()).toEqual(":parked");
  });
});
