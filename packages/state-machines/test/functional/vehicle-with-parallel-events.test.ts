import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";
import {
  assertSmCanTransition,
  assertSmCannotTransition,
  assertSmState,
} from "@blazetrails/state-machines/test-helper";
import { InvalidParallelTransition } from "@blazetrails/state-machines/error";
import { assertRaises } from "../support/assertions.js";

describe("VehicleWithParallelEventsTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should fail if any event cannot transition", async () => {
    await assertSmCannotTransition(vehicle, "cancel_insurance", { machineName: "insurance_state" });
    expect(await vehicle.fireEvents("ignite", "cancel_insurance")).toBeFalsy();
  });

  it("should be successful if all events transition", async () => {
    await assertSmCanTransition(vehicle, "ignite");
    await assertSmCanTransition(vehicle, "buy_insurance", { machineName: "insurance_state" });
    expect(await vehicle.fireEvents("ignite", "buy_insurance")).toBeTruthy();
    assertSmState(vehicle, "idling");
    assertSmState(vehicle, "active", { machineName: "insurance_state" });
  });

  it("should not save if skipping action", async () => {
    expect(await vehicle.fireEvents("ignite", "buy_insurance", false)).toBeTruthy();
    expect(vehicle.saved).toBeFalsy();
    assertSmState(vehicle, "idling");
    assertSmState(vehicle, "active", { machineName: "insurance_state" });
  });

  it("should raise exception if any event cannot transition on bang", async () => {
    await assertSmCanTransition(vehicle, "ignite");
    await assertSmCannotTransition(vehicle, "cancel_insurance", { machineName: "insurance_state" });
    const exception: any = await assertRaises(InvalidParallelTransition, async () => {
      await vehicle.fireEventsBang("ignite", "cancel_insurance");
    });
    expect(exception.object).toEqualRuby(vehicle);
    expect(exception.events).toEqual(["ignite", "cancel_insurance"]);
  });

  it("should not raise exception if all events transition on bang", async () => {
    await assertSmCanTransition(vehicle, "ignite");
    await assertSmCanTransition(vehicle, "buy_insurance", { machineName: "insurance_state" });
    expect(await vehicle.fireEventsBang("ignite", "buy_insurance")).toBeTruthy();
    assertSmState(vehicle, "idling");
    assertSmState(vehicle, "active", { machineName: "insurance_state" });
  });

  it("should not save if skipping action on bang", async () => {
    expect(await vehicle.fireEventsBang("ignite", "buy_insurance", false)).toBeTruthy();
    expect(vehicle.saved).toBeFalsy();
    assertSmState(vehicle, "idling");
    assertSmState(vehicle, "active", { machineName: "insurance_state" });
  });
});
