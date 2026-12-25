import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleRepairedTest", () => {
  let vehicle: any;

  beforeEach(async () => {
    vehicle = new Vehicle();
    await vehicle.ignite();
    await vehicle.shiftUp();
    await vehicle.crash();
    await vehicle.repair();
  });

  it("should be in parked state", () => {
    expect(vehicle.state).toEqual("parked");
  });

  it("should not have a busy auto shop", () => {
    expect(vehicle.autoShop.isAvailable()).toBeTruthy();
  });
});
