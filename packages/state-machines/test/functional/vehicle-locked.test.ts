import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleLockedTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
    vehicle.state = "locked";
  });

  it("should be parked after park", async () => {
    await vehicle.park();
    expect(vehicle.isParked()).toBeTruthy();
  });

  it("should be parked after ignite", async () => {
    await vehicle.ignite();
    expect(vehicle.isParked()).toBeTruthy();
  });

  it("should be parked after shift up", async () => {
    await vehicle.shiftUp();
    expect(vehicle.isParked()).toBeTruthy();
  });

  it("should be parked after shift down", async () => {
    await vehicle.shiftDown();
    expect(vehicle.isParked()).toBeTruthy();
  });
});
