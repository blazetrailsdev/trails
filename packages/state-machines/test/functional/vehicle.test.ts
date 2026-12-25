import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";

describe("VehicleTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should not allow access to subclass events", () => {
    expect(vehicle).not.toRespondTo("reverse");
  });

  it("should have human state names", () => {
    expect((Vehicle as any).humanStateName("parked")).toEqual("parked");
  });

  it("should have human state event names", () => {
    expect((Vehicle as any).humanStateEventName("park")).toEqual("park");
  });
});
