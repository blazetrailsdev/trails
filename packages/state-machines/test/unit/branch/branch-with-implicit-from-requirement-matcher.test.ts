import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleFromRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ from: ["idling", "parked"] });
  });

  it("should match if included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeTruthy();
  });

  it("should not match if not included", async () => {
    expect(await branch.matches(object, { from: "first_gear" })).toBeFalsy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["idling", "parked"]);
  });
});
