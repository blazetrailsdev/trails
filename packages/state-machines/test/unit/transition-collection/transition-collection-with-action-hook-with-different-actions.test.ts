import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithActionHookWithDifferentActionsTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    rbModDefineMethod(klass, "saveStatus", function (this: any) {
      return true;
    });
    machine = new Machine(klass, "status", { initial: "first_gear", action: "saveStatus" });
    machine.state("second_gear");
    machine.event("shift_up");
    result = await new TransitionCollection([
      transition,
      new Transition(object, machine, "shift_up", "first_gear", "second_gear"),
    ]).perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should run action", () => {
    expect(object.saved).toBeTruthy();
  });

  it("should have already persisted when running action", () => {
    expect(object.stateOnSave).toEqual("idling");
  });

  it("should not have event during action", () => {
    expect(object.stateEventOnSave).toBeNull();
  });

  it("should not write event", () => {
    expect(object.stateEvent).toBeNull();
  });

  it("should not have event transition during save", () => {
    expect(object.stateEventTransitionOnSave).toBeNull();
  });

  it("should not write event attribute", () => {
    expect(object.stateEventTransition).toBeNull();
  });
});
