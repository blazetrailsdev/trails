import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithDifferentRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ from: "parked", to: "idling", on: "ignite" });
  });

  it("should match empty query", async () => {
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should match if all requirements match", async () => {
    expect(
      await branch.matches(object, { from: "parked", to: "idling", on: "ignite" }),
    ).toBeTruthy();
  });

  it("should not match if from not included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeFalsy();
  });

  it("should not match if to not included", async () => {
    expect(await branch.matches(object, { to: "parked" })).toBeFalsy();
  });

  it("should not match if on not included", async () => {
    expect(await branch.matches(object, { on: "park" })).toBeFalsy();
  });

  it("should be nil if unmatched", async () => {
    expect(await branch.match(object, { from: "parked", to: "idling", on: "park" })).toBeNull();
  });

  it("should include all known states", () => {
    expect(branch.knownStates).toEqual(["parked", "idling"]);
  });

  it("should not duplicate known statse", () => {
    const branch: any = new Branch({ exceptFrom: "idling", to: "idling", on: "ignite" });
    expect(branch.knownStates).toEqual(["idling"]);
  });
});
