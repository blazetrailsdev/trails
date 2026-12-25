import { beforeEach, describe, expect, it } from "vitest";
import "../test-helper.js";
import { Vehicle } from "../files/models/vehicle.js";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Transition } from "@blazetrails/state-machines/transition";

describe("VehicleUnsavedTest", () => {
  let vehicle: any;

  beforeEach(() => {
    vehicle = new Vehicle();
  });

  it("should be in parked state", () => {
    expect(vehicle.state).toEqual("parked");
  });

  it("should raise exception if checking invalid state", () => {
    expect(() => {
      vehicle.isState("invalid");
    }).toThrow(IndexError);
  });

  it("should raise exception if getting name of invalid state", () => {
    vehicle.state = "invalid";
    expect(() => {
      void vehicle.stateName;
    }).toThrow(ArgumentError);
  });

  it("should be parked", () => {
    expect(vehicle.isParked()).toBeTruthy();
    expect(vehicle.isState("parked")).toBeTruthy();
    expect(vehicle.stateName).toEqual("parked");
    expect(vehicle.humanStateName).toEqual("parked");
  });

  it("should not be idling", () => {
    expect(vehicle.isIdling()).toBeFalsy();
  });

  it("should not be first gear", () => {
    expect(vehicle.isFirstGear()).toBeFalsy();
  });

  it("should not be second gear", () => {
    expect(vehicle.isSecondGear()).toBeFalsy();
  });

  it("should not be stalled", () => {
    expect(vehicle.isStalled()).toBeFalsy();
  });

  it("should not be able to park", async () => {
    expect(await vehicle.canPark()).toBeFalsy();
  });

  it("should not have a transition for park", async () => {
    expect(await vehicle.parkTransition()).toBeNull();
  });

  it("should not allow park", async () => {
    expect(await vehicle.park()).toBeFalsy();
  });

  it("should be able to ignite", async () => {
    expect(await vehicle.canIgnite()).toBeTruthy();
  });

  it("should have a transition for ignite", async () => {
    const transition: any = await vehicle.igniteTransition();
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("idling");
    expect(transition.event).toEqual("ignite");
    expect(transition.attribute).toEqual("state");
    expect(transition.object).toEqualRuby(vehicle);
  });

  it("should have a list of possible events", async () => {
    expect(await vehicle.stateEvents()).toEqual(["ignite"]);
  });

  it("should have a list of possible transitions", async () => {
    expect(
      (await vehicle.stateTransitions()).map((transition: any) => transition.attributes),
    ).toEqualRuby([
      { object: vehicle, attribute: "state", event: "ignite", from: "parked", to: "idling" },
    ]);
  });

  it("should have a list of possible paths", async () => {
    expect(await vehicle.statePaths({ to: "first_gear" })).toEqualRuby([
      [
        new Transition(vehicle, (Vehicle as any).stateMachine(), "ignite", "parked", "idling"),
        new Transition(
          vehicle,
          (Vehicle as any).stateMachine(),
          "shift_up",
          "idling",
          "first_gear",
        ),
      ],
    ]);
  });

  it("should allow generic event to fire", async () => {
    expect(await vehicle.fireStateEvent("ignite")).toBeTruthy();
    expect(vehicle.state).toEqual("idling");
  });

  it("should pass arguments through to generic event runner", async () => {
    await vehicle.fireStateEvent("ignite", 1, 2, 3);
    expect(vehicle.lastTransitionArgs).toEqual([1, 2, 3]);
  });

  it("should allow skipping action through generic event runner", async () => {
    await vehicle.fireStateEvent("ignite", false);
    expect(vehicle.saved).toBeFalsy();
  });

  it("should raise error with invalid event through generic event runer", async () => {
    await expect(
      (async () => {
        await vehicle.fireStateEvent("invalid");
      })(),
    ).rejects.toThrow(IndexError);
  });

  it("should allow ignite", async () => {
    expect(await vehicle.ignite()).toBeTruthy();
    expect(vehicle.state).toEqual("idling");
  });

  it("should allow ignite with skipped action", async () => {
    expect(await vehicle.ignite(false)).toBeTruthy();
    expect(vehicle.isNewRecord()).toBeTruthy();
  });

  it("should allow ignite bang", async () => {
    expect(await vehicle.igniteBang()).toBeTruthy();
  });

  it("should allow ignite bang with skipped action", async () => {
    expect(await vehicle.igniteBang(false)).toBeTruthy();
    expect(vehicle.isNewRecord()).toBeTruthy();
  });

  it("should be saved after successful event", async () => {
    await vehicle.ignite();
    expect(vehicle.isNewRecord()).toBeFalsy();
  });

  it("should not allow idle", async () => {
    expect(await vehicle.idle()).toBeFalsy();
  });

  it("should not allow shift up", async () => {
    expect(await vehicle.shiftUp()).toBeFalsy();
  });

  it("should not allow shift down", async () => {
    expect(await vehicle.shiftDown()).toBeFalsy();
  });

  it("should not allow crash", async () => {
    expect(await vehicle.crash()).toBeFalsy();
  });

  it("should not allow repair", async () => {
    expect(await vehicle.repair()).toBeFalsy();
  });

  it("should be insurance inactive", () => {
    expect(vehicle.isInsuranceInactive()).toBeTruthy();
  });

  it("should be able to buy", async () => {
    expect(await vehicle.canBuyInsurance()).toBeTruthy();
  });

  it("should allow buying insurance", async () => {
    expect(await vehicle.buyInsurance()).toBeTruthy();
  });

  it("should allow buying insurance bang", async () => {
    expect(await vehicle.buyInsuranceBang()).toBeTruthy();
  });

  it("should allow ignite buying insurance with skipped action", async () => {
    expect(await vehicle.buyInsuranceBang(false)).toBeTruthy();
    expect(vehicle.isNewRecord()).toBeTruthy();
  });

  it("should not be insurance active", () => {
    expect(vehicle.isInsuranceActive()).toBeFalsy();
  });

  it("should not be able to cancel", async () => {
    expect(await vehicle.canCancelInsurance()).toBeFalsy();
  });

  it("should not allow cancelling insurance", async () => {
    expect(await vehicle.cancelInsurance()).toBeFalsy();
  });
});
