import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionAfterBeingRolledBackTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
    object.state = "idling";
    transition.rollback();
  });

  it("should update state value to from state", () => {
    expect(object.state).toEqual("parked");
  });

  it("should not change from state", () => {
    expect(transition.from).toEqual("parked");
  });

  it("should not change to state", () => {
    expect(transition.to).toEqual("idling");
  });

  it("should still be able to persist", () => {
    transition.persist();
    expect(object.state).toEqual("idling");
  });
});
