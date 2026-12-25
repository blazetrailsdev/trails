import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleSecondGearTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
    for (let i = 0; i < 2; i += 1) {
      await vehicle.shiftUp();
    }
  });

  it("should be in second gear state", () => {
    expect(vehicle.state).toEqual("second_gear");
  });

  it("should be second gear", () => {
    expect(vehicle.isSecondGear()).toBeTruthy();
  });

  it("should not allow park", async () => {
    expect(await vehicle.park()).toBeFalsy();
  });

  it("should not allow idle", async () => {
    expect(await vehicle.idle()).toBeFalsy();
  });

  it("should allow shift up", async () => {
    expect(await vehicle.shiftUp()).toBeTruthy();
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
