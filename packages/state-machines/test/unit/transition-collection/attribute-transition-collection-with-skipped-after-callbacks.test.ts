import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("AttributeTransitionCollectionWithSkippedAfterCallbacksTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;

  beforeEach(() => {
    klass = newClass();
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    object.stateEvent = "ignite";
    object.statusEvent = "shift_up";
    transitions = new AttributeTransitionCollection(
      [
        (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
        (statusTransition = new Transition(
          object,
          status,
          "shift_up",
          "first_gear",
          "second_gear",
        )),
      ],
      { after: false },
    );
  });

  it("should clear events", async () => {
    await transitions.perform();
    expect(object.stateEvent).toBeNull();
    expect(object.statusEvent).toBeNull();
  });

  it("should write event transitions if success", async () => {
    await transitions.perform(() => true);
    expect(object.stateEventTransition).toEqualRuby(stateTransition);
    expect(object.statusEventTransition).toEqualRuby(statusTransition);
  });

  it("should not write event transitions if failed", async () => {
    await transitions.perform(() => false);
    expect(object.stateEventTransition).toBeNull();
    expect(object.statusEventTransition).toBeNull();
  });
});
