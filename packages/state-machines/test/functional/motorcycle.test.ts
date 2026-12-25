import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Motorcycle } from "../files/models/motorcycle.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("MotorcycleTest", () => {
  let motorcycle: any;

  beforeEach(() => {
    motorcycle = new Motorcycle();
  });

  it("should be in idling state", () => {
    expect(motorcycle.state).toEqual("idling");
  });

  it("should allow park", async () => {
    expect(await motorcycle.park()).toBeTruthy();
  });

  it("should not allow ignite", async () => {
    expect(await motorcycle.ignite()).toBeFalsy();
  });

  it("should allow shift up", async () => {
    expect(await motorcycle.shiftUp()).toBeTruthy();
  });

  it("should not allow shift down", async () => {
    expect(await motorcycle.shiftDown()).toBeFalsy();
  });

  it("should not allow crash", async () => {
    expect(await motorcycle.crash()).toBeFalsy();
  });

  it("should not allow repair", async () => {
    expect(await motorcycle.repair()).toBeFalsy();
  });

  it("should inherit decibels from superclass", async () => {
    await motorcycle.park();
    expect(motorcycle.decibels()).toBeWithinDelta(0.0, 0.001);
  });

  it("should use decibels defined in state", async () => {
    await motorcycle.shiftUp();
    expect(motorcycle.decibels()).toBeWithinDelta(1.0, 0.001);
  });

  it("should not inherit from superclass if value is set", async () => {
    const vehicle: any = new Vehicle();
    await motorcycle.shiftUp();
    expect(vehicle.decibels()).toBeWithinDelta(0.0, 0.001);
  });
});
