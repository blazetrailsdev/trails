import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Car } from "../files/models/car.js";
import {
  assertSmCanTransition,
  assertSmCannotTransition,
  assertSmState,
  assertSmTransition,
} from "@blazetrails/state-machines/test-helper";

describe("CarTest", () => {
  let car: any;

  beforeEach(() => {
    car = new Car();
  });

  it("should be in parked state", () => {
    assertSmState(car, "parked");
  });

  it("should not have the seatbelt on", () => {
    expect(car.seatbeltOn).toBeFalsy();
  });

  it("should not allow park", async () => {
    await assertSmCannotTransition(car, "park");
  });

  it("should allow ignite", async () => {
    await assertSmTransition(car, "ignite", "idling");
  });

  it("should not allow idle", async () => {
    await assertSmCannotTransition(car, "idle");
  });

  it("should not allow shift up", async () => {
    await assertSmCannotTransition(car, "shift_up");
  });

  it("should not allow shift down", async () => {
    await assertSmCannotTransition(car, "shift_down");
  });

  it("should not allow crash", async () => {
    await assertSmCannotTransition(car, "crash");
  });

  it("should not allow repair", async () => {
    await assertSmCannotTransition(car, "repair");
  });

  it("should allow reverse", async () => {
    await assertSmCanTransition(car, "reverse");
  });
});
