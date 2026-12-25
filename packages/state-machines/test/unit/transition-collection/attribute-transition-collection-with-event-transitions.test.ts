import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("AttributeTransitionCollectionWithEventTransitionsTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let stateTransition: any;
  let statusTransition: any;
  let transitions: any;
  let result: any;

  beforeEach(async () => {
    klass = newClass();
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    object.stateEventTransition = stateTransition = new Transition(
      object,
      state,
      "ignite",
      "parked",
      "idling",
    );
    object.statusEventTransition = statusTransition = new Transition(
      object,
      status,
      "shift_up",
      "first_gear",
      "second_gear",
    );
    transitions = new AttributeTransitionCollection([stateTransition, statusTransition]);
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should persist states", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should not write events", () => {
    expect(object.stateEvent).toBeNull();
    expect(object.statusEvent).toBeNull();
  });

  it("should clear event transitions", () => {
    expect(object.stateEventTransition).toBeNull();
    expect(object.statusEventTransition).toBeNull();
  });
});
