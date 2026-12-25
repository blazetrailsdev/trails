import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("BlacklistMatcherTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = new BlacklistMatcher(["parked", "idling"]);
  });

  it("should have values", () => {
    expect(matcher.values).toEqual(["parked", "idling"]);
  });

  it("should filter known values", () => {
    expect(matcher.filter(["parked", "idling", "first_gear"])).toEqual(["first_gear"]);
  });

  it("should match unknown values", () => {
    expect(matcher.matches("first_gear")).toBeTruthy();
  });

  it("should not match known values", () => {
    expect(matcher.matches("parked")).toBeFalsy();
  });

  it("should have a description", () => {
    expect(matcher.description()).toEqual("all - [:parked, :idling]");
    const localMatcher: any = new BlacklistMatcher(["parked"]);
    expect(localMatcher.description()).toEqual("all - :parked");
  });
});
