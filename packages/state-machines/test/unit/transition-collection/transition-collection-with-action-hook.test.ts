import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionWithActionHookTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    result = await new TransitionCollection([transition]).perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should run action", () => {
    expect(object.saved).toBeTruthy();
  });

  it("should not have already persisted when running action", () => {
    expect(object.stateOnSave).toEqual("parked");
  });

  it("should persist", () => {
    expect(object.state).toEqual("idling");
  });

  it("should not have event during action", () => {
    expect(object.stateEventOnSave).toBeNull();
  });

  it("should not write event", () => {
    expect(object.stateEvent).toBeNull();
  });

  it("should have event transition during action", () => {
    expect(object.stateEventTransitionOnSave).toEqualRuby(transition);
  });

  it("should not write event transition", () => {
    expect(object.stateEventTransition).toBeNull();
  });

  it("should mark event transition as transient", () => {
    expect(transition.isTransient()).toBeTruthy();
  });
});
