import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleFirstGearTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
    await vehicle.shiftUp();
  });

  it("should be in first gear state", () => {
    expect(vehicle.state).toEqual("first_gear");
  });

  it("should be first gear", () => {
    expect(vehicle.isFirstGear()).toBeTruthy();
  });

  it("should allow park", async () => {
    expect(await vehicle.park()).toBeTruthy();
  });

  it("should allow idle", async () => {
    expect(await vehicle.idle()).toBeTruthy();
  });

  it("should allow shift up", async () => {
    expect(await vehicle.shiftUp()).toBeTruthy();
  });

  it("should not allow shift down", async () => {
    expect(await vehicle.shiftDown()).toBeFalsy();
  });

  it("should allow crash", async () => {
    expect(await vehicle.crash()).toBeTruthy();
  });

  it("should not allow repair", async () => {
    expect(await vehicle.repair()).toBeFalsy();
  });
});
