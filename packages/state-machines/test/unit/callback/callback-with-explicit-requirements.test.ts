import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Callback } from "@blazetrails/state-machines/callback";

describe("CallbackWithExplicitRequirementsTest", () => {
  let object: any;
  let callback: any;

  beforeEach(() => {
    object = {};
    callback = new Callback("before", { from: "parked", to: "idling", on: "ignite", do: () => {} });
  });

  it("should call with empty context", async () => {
    expect(await callback.call(object, {})).toBeTruthy();
  });

  it("should not call if from not included", async () => {
    expect(await callback.call(object, { from: "idling" })).toBeFalsy();
  });

  it("should not call if to not included", async () => {
    expect(await callback.call(object, { to: "parked" })).toBeFalsy();
  });

  it("should not call if on not included", async () => {
    expect(await callback.call(object, { on: "park" })).toBeFalsy();
  });

  it("should call if all requirements met", async () => {
    expect(
      await callback.call(object, { from: "parked", to: "idling", on: "ignite" }),
    ).toBeTruthy();
  });

  it("should include in known states", () => {
    expect(callback.knownStates).toEqual(["parked", "idling"]);
  });
});
