import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { LoopbackMatcher } from "@blazetrails/state-machines/matcher";

describe("LoopbackMatcherTest", () => {
  let matcher: any;

  beforeEach(() => {
    matcher = LoopbackMatcher.instance();
  });

  it("should have no values", () => {
    expect(matcher.values).toHaveLength(0);
  });

  it("should filter all values", () => {
    expect(matcher.filter(["parked", "idling"])).toHaveLength(0);
  });

  it("should match if from context is same", () => {
    expect(matcher.matches("parked", { from: "parked" })).toBeTruthy();
  });

  it("should not match if from context is different", () => {
    expect(matcher.matches("parked", { from: "idling" })).toBeFalsy();
  });

  it("should have a description", () => {
    expect(matcher.description()).toEqual("same");
  });
});
