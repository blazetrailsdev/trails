import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";
import {
  assertSmEventRaisesError,
  assertSmEventTriggers,
  refuteSmEventTriggers,
} from "@blazetrails/state-machines/test-helper";
import { InvalidTransition } from "@blazetrails/state-machines/error";

describe("VehicleParkedTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should be in parked state", () => {
    expect(vehicle.state).toEqual("parked");
  });

  it("should not have the seatbelt on", () => {
    expect(vehicle.seatbeltOn).toBeFalsy();
  });

  it("should not allow park", async () => {
    expect(await vehicle.park()).toBeFalsy();
  });

  it("should allow ignite", async () => {
    await assertSmEventTriggers(vehicle, "ignite");
    expect(vehicle.state).toEqual("idling");
  });

  it("should not allow idle", async () => {
    await refuteSmEventTriggers(vehicle, "idle");
  });

  it("should not allow shift up", async () => {
    await refuteSmEventTriggers(vehicle, "shift_up");
  });

  it("should not allow shift down", async () => {
    await refuteSmEventTriggers(vehicle, "shift_down");
  });

  it("should not allow crash", async () => {
    await refuteSmEventTriggers(vehicle, "crash");
  });

  it("should not allow repair", async () => {
    await refuteSmEventTriggers(vehicle, "repair");
  });

  it("should raise exception if repair not allowed!", async () => {
    await assertSmEventRaisesError(vehicle, "repair", InvalidTransition);
  });
});
