import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleThirdGearTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
    for (let i = 0; i < 3; i += 1) {
      await vehicle.shiftUp();
    }
  });

  it("should be in third gear state", () => {
    expect(vehicle.state).toEqual("third_gear");
  });

  it("should be third gear", () => {
    expect(vehicle.isThirdGear()).toBeTruthy();
  });

  it("should not allow park", async () => {
    expect(await vehicle.park()).toBeFalsy();
  });

  it("should not allow idle", async () => {
    expect(await vehicle.idle()).toBeFalsy();
  });

  it("should not allow shift up", async () => {
    expect(await vehicle.shiftUp()).toBeFalsy();
  });

  it("should allow shift down", async () => {
    expect(await vehicle.shiftDown()).toBeTruthy();
  });

  it("should allow crash", async () => {
    expect(await vehicle.crash()).toBeTruthy();
  });

  it("should not allow repair", async () => {
    expect(await vehicle.repair()).toBeFalsy();
  });
});
