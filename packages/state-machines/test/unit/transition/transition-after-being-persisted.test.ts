import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionAfterBeingPersistedTest", () => {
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
    transition.persist();
  });

  it("should update state value", () => {
    expect(object.state).toEqual("idling");
  });

  it("should not change from state", () => {
    expect(transition.from).toEqual("parked");
  });

  it("should not change to state", () => {
    expect(transition.to).toEqual("idling");
  });

  it("should not be able to persist twice", () => {
    object.state = "parked";
    transition.persist();
    expect(object.state).toEqual("parked");
  });

  it("should be able to persist again after resetting", async () => {
    object.state = "parked";
    await transition.reset();
    transition.persist();
    expect(object.state).toEqual("idling");
  });

  it("should revert to from state on rollback", () => {
    transition.rollback();
    expect(object.state).toEqual("parked");
  });
});
