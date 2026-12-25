import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleExceptFromRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ exceptFrom: ["idling", "parked"] });
  });

  it("should match if not included", async () => {
    expect(await branch.matches(object, { from: "first_gear" })).toBeTruthy();
  });

  it("should not match if included", async () => {
    expect(await branch.matches(object, { from: "idling" })).toBeFalsy();
  });

  it("should be included in known states", () => {
    expect(branch.knownStates).toEqual(["idling", "parked"]);
  });
});
