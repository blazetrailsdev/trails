import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithEmptyActionsTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;
  let result: any;

  beforeEach(async () => {
    klass = newClass();
    state = new Machine(klass, { initial: "parked" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    transitions = new TransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]);
    object.state = "idling";
    object.status = "second_gear";
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should persist states", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should store results in transitions", () => {
    expect(stateTransition.result).toBeNull();
    expect(statusTransition.result).toBeNull();
  });
});
