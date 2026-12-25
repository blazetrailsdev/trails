import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModDefineMethod, rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Transition } from "@blazetrails/state-machines/transition";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionWithActionHookMultipleTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let statusMachine: any;
  let stateTransition: any;
  let statusTransition: any;
  let result: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    statusMachine = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    statusMachine.state("second_gear");
    statusMachine.event("shift_up");
    rbModRemoveMethod(klass, "save");
    rbModDefineMethod(klass, "save", async function save(this: any) {
      this.saved = true;
      this.stateOnSave = this.state;
      this.stateEventOnSave = this.stateEvent;
      this.stateEventTransitionOnSave = this.stateEventTransition;
      this.statusOnSave = this.status;
      this.statusEventOnSave = this.statusEvent;
      this.statusEventTransitionOnSave = this.statusEventTransition;
      await rbCallSuper(this, save);
      return 1;
    });
    object = new klass();
    stateTransition = new Transition(object, machine, "ignite", "parked", "idling");
    statusTransition = new Transition(
      object,
      statusMachine,
      "shift_up",
      "first_gear",
      "second_gear",
    );
    result = await new TransitionCollection([stateTransition, statusTransition]).perform();
  });

  it("should succeed", () => {
    expect(result).toEqual(1);
  });

  it("should run action", () => {
    expect(object.saved).toBeTruthy();
  });

  it("should not have already persisted when running action", () => {
    expect(object.stateOnSave).toEqual("parked");
    expect(object.statusOnSave).toEqual("first_gear");
  });

  it("should persist", () => {
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("second_gear");
  });

  it("should not have events during action", () => {
    expect(object.stateEventOnSave).toBeNull();
    expect(object.statusEventOnSave).toBeNull();
  });

  it("should not write events", () => {
    expect(object.stateEvent).toBeNull();
    expect(object.statusEvent).toBeNull();
  });

  it("should have event transitions during action", () => {
    expect(object.stateEventTransitionOnSave).toEqualRuby(stateTransition);
    expect(object.statusEventTransitionOnSave).toEqualRuby(statusTransition);
  });

  it("should not write event transitions", () => {
    expect(object.stateEventTransition).toBeNull();
    expect(object.statusEventTransition).toBeNull();
  });

  it("should mark event transitions as transient", () => {
    expect(stateTransition.isTransient()).toBeTruthy();
    expect(statusTransition.isTransient()).toBeTruthy();
  });
});
