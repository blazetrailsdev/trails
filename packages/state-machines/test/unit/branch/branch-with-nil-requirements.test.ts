import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithNilRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ from: null, to: null });
  });

  it("should match empty query", async () => {
    expect(await branch.matches(object)).toBeTruthy();
  });

  it("should match if all requirements match", async () => {
    expect(await branch.matches(object, { from: null, to: null })).toBeTruthy();
  });

  it("should not match if from not included", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeFalsy();
  });

  it("should not match if to not included", async () => {
    expect(await branch.matches(object, { to: "idling" })).toBeFalsy();
  });

  it("should include all known states", () => {
    expect(branch.knownStates).toEqual([null]);
  });
});
