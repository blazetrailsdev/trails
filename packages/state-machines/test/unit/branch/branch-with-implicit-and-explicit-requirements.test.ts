import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithImplicitAndExplicitRequirementsTest", () => {
  let branch: any;

  beforeEach(() => {
    branch = new Branch({ parked: "idling", from: "parked" });
  });

  it("should create multiple requirements", () => {
    expect(branch.stateRequirements.length).toEqual(2);
  });

  it("should create implicit requirements for implicit options", () => {
    expect(
      branch.stateRequirements.some(
        (stateRequirement: any) =>
          String(stateRequirement.from.values) === "parked" &&
          String(stateRequirement.to.values) === "idling",
      ),
    ).toBeTruthy();
  });

  it("should create implicit requirements for explicit options", () => {
    expect(
      branch.stateRequirements.some(
        (stateRequirement: any) =>
          String(stateRequirement.from.values) === "from" &&
          String(stateRequirement.to.values) === "parked",
      ),
    ).toBeTruthy();
  });
});
