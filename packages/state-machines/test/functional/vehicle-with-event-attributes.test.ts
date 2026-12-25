import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleWithEventAttributesTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
    vehicle.stateEvent = "ignite";
  });

  it("should fail if event is invalid", async () => {
    vehicle.stateEvent = "invalid";
    expect(await vehicle.save()).toBeFalsy();
    expect(vehicle.state).toEqual("parked");
  });

  it("should fail if event has no transition", async () => {
    vehicle.stateEvent = "park";
    expect(await vehicle.save()).toBeFalsy();
    expect(vehicle.state).toEqual("parked");
  });

  it("should return original action value on success", async () => {
    expect(await vehicle.save()).toEqualRuby(vehicle);
  });

  it("should transition state on success", async () => {
    await vehicle.save();
    expect(vehicle.state).toEqual("idling");
  });
});
