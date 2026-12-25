import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Branch } from "@blazetrails/state-machines/branch";

describe("BranchWithMultipleImplicitRequirementsTest", () => {
  let object: any;
  let branch: any;

  beforeEach(() => {
    object = {};
    branch = new Branch({ parked: "idling", idling: "first_gear", on: "ignite" });
  });

  it("should create multiple state requirements", () => {
    expect(branch.stateRequirements.length).toEqual(2);
  });

  it("should not match event as state requirement", async () => {
    expect(await branch.matches(object, { from: "on", to: "ignite" })).toBeFalsy();
  });

  it("should match if from included in any", async () => {
    expect(await branch.matches(object, { from: "parked" })).toBeTruthy();
    expect(await branch.matches(object, { from: "idling" })).toBeTruthy();
  });

  it("should not match if from not included in any", async () => {
    expect(await branch.matches(object, { from: "first_gear" })).toBeFalsy();
  });

  it("should match if to included in any", async () => {
    expect(await branch.matches(object, { to: "idling" })).toBeTruthy();
    expect(await branch.matches(object, { to: "first_gear" })).toBeTruthy();
  });

  it("should not match if to not included in any", async () => {
    expect(await branch.matches(object, { to: "parked" })).toBeFalsy();
  });

  it("should match if all options match", async () => {
    expect(
      await branch.matches(object, { from: "parked", to: "idling", on: "ignite" }),
    ).toBeTruthy();
    expect(
      await branch.matches(object, { from: "idling", to: "first_gear", on: "ignite" }),
    ).toBeTruthy();
  });

  it("should not match if any options do not match", async () => {
    expect(await branch.matches(object, { from: "parked", to: "idling", on: "park" })).toBeFalsy();
    expect(
      await branch.matches(object, { from: "parked", to: "first_gear", on: "park" }),
    ).toBeFalsy();
  });

  it("should include all known states", () => {
    expect([...branch.knownStates].sort()).toEqual(["first_gear", "idling", "parked"]);
  });

  it("should not duplicate known statse", () => {
    const branch: any = new Branch({ parked: "idling", first_gear: "idling" });
    expect([...branch.knownStates].sort()).toEqual(["first_gear", "idling", "parked"]);
  });
});
