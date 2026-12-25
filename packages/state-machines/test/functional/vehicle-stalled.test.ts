import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleStalledTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
    await vehicle.shiftUp();
    await vehicle.crash();
  });

  it("should be in stalled state", () => {
    expect(vehicle.state).toEqual("stalled");
  });

  it("should be stalled", () => {
    expect(vehicle.isStalled()).toBeTruthy();
  });

  it("should be towed", () => {
    expect(vehicle.autoShop.isBusy()).toBeTruthy();
    expect(vehicle.autoShop.numCustomers).toEqual(1);
  });

  it("should have an increased insurance premium", () => {
    expect(vehicle.insurancePremium).toEqual(150);
  });

  it("should not allow park", async () => {
    expect(await vehicle.park()).toBeFalsy();
  });

  it("should allow ignite", async () => {
    expect(await vehicle.ignite()).toBeTruthy();
  });

  it("should not change state when ignited", () => {
    expect(vehicle.state).toEqual("stalled");
  });

  it("should not allow idle", async () => {
    expect(await vehicle.idle()).toBeFalsy();
  });

  it("should now allow shift up", async () => {
    expect(await vehicle.shiftUp()).toBeFalsy();
  });

  it("should not allow shift down", async () => {
    expect(await vehicle.shiftDown()).toBeFalsy();
  });

  it("should not allow crash", async () => {
    expect(await vehicle.crash()).toBeFalsy();
  });

  it("should allow repair if auto shop is busy", async () => {
    expect(await vehicle.repair()).toBeTruthy();
  });

  it("should not allow repair if auto shop is available", async () => {
    await vehicle.autoShop.fixVehicle();
    expect(await vehicle.repair()).toBeFalsy();
  });
});
