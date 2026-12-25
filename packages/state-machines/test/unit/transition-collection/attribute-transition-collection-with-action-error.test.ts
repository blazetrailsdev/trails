import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

describe("AttributeTransitionCollectionWithActionErrorTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;

  beforeEach(async () => {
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
    transitions = new AttributeTransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]);
    try {
      await transitions.perform(() => raise(new ArgumentError()));
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
    }
  });

  it("should not persist states", () => {
    expect(object.state).toEqual("parked");
    expect(object.status).toEqual("first_gear");
  });

  it("should not clear events", () => {
    expect(object.stateEvent).toEqual("ignite");
    expect(object.statusEvent).toEqual("shift_up");
  });

  it("should not write event transitions", () => {
    expect(object.stateEventTransition).toBeNull();
    expect(object.statusEventTransition).toBeNull();
  });
});
