import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";
import {
  assertSmCanTransition,
  assertSmCannotTransition,
  assertSmState,
} from "@blazetrails/state-machines/test-helper";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjSingletonClass, rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("VehicleIdlingTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
  });

  it("should be in idling state", () => {
    assertSmState(vehicle, "idling");
  });

  it("should be idling", () => {
    expect(vehicle.isIdling()).toBeTruthy();
  });

  it("should have seatbelt on", () => {
    expect(vehicle.seatbeltOn).toBeTruthy();
  });

  it("should track time elapsed", () => {
    expect(vehicle.timeElapsed).not.toBeNull();
  });

  it("should allow park", async () => {
    await assertSmCanTransition(vehicle, "park");
  });

  it("should call park with bang action", async () => {
    rbModDefineMethod(rbObjSingletonClass(vehicle), "park", async function park(this: any) {
      return (await rbCallSuper(this, park)) && 1;
    });
    expect(await vehicle.parkBang()).toEqual(1);
  });

  it("should not allow idle", async () => {
    await assertSmCannotTransition(vehicle, "idle");
  });

  it("should allow shift up", async () => {
    await assertSmCanTransition(vehicle, "shift_up");
  });

  it("should not allow shift down", async () => {
    await assertSmCannotTransition(vehicle, "shift_down");
  });

  it("should not allow crash", async () => {
    await assertSmCannotTransition(vehicle, "crash");
  });

  it("should not allow repair", async () => {
    await assertSmCannotTransition(vehicle, "repair");
  });
});
