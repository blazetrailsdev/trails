import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";
import {
  assertAfterTransition,
  assertBeforeTransition,
  assertSmTriggersEvent,
} from "@blazetrails/state-machines/test-helper";

describe("VehicleCallbacksTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should have before transition put on seatbelt", () => {
    assertBeforeTransition(Vehicle, { from: "parked", do: "putOnSeatbelt" });
  });

  it("should have before transition increase insurance premium", () => {
    assertBeforeTransition(Vehicle, { to: "stalled", do: "increaseInsurancePremium" });
  });

  it("should have after transition tow on crash", () => {
    assertAfterTransition(Vehicle, { on: "crash", do: "tow" });
  });

  it("should have after transition fix on repair", () => {
    assertAfterTransition(Vehicle, { on: "repair", do: "fix" });
  });

  it("crash should trigger crash event", async () => {
    await vehicle.ignite();
    await vehicle.shiftUp();
    expect(vehicle.autoShop.isAvailable()).toBeTruthy();
    await assertSmTriggersEvent(vehicle, "crash", () => vehicle.crashBang());
  });

  it("ignite should trigger ignite event from parked", async () => {
    await assertSmTriggersEvent(vehicle, "ignite", () => vehicle.igniteBang());
  });

  it("park should trigger park event from idling", async () => {
    await vehicle.ignite();
    await assertSmTriggersEvent(vehicle, "park", () => vehicle.parkBang());
  });

  it("put on seatbelt callback executes", async () => {
    expect(vehicle.seatbeltOn).toBeFalsy();
    await vehicle.ignite();
    expect(
      vehicle.seatbeltOn,
      "Expected seatbelt to be on after leaving parked state",
    ).toBeTruthy();
  });

  it("remove seatbelt callback executes", async () => {
    await vehicle.ignite();
    expect(vehicle.seatbeltOn).toBeTruthy();
    await vehicle.park();
    expect(vehicle.seatbeltOn, "Expected seatbelt to be off after parking").toBeFalsy();
  });

  it("insurance premium increases when stalling", async () => {
    const originalPremium: any = vehicle.insurancePremium;
    await vehicle.ignite();
    await vehicle.shiftUp();
    await vehicle.crashBang();
    expect(vehicle.insurancePremium).toBeGreaterThan(originalPremium);
  });
});
