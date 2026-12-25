import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { actionHook } from "./transition-collection-with-action-hook-base.js";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";

describe("TransitionCollectionWithActionHookAndSkippedAfterCallbacksTest", () => {
  let klass: any;
  let superclass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    ({ klass, superclass, machine, object, transition } = actionHook());
    result = await new TransitionCollection([transition], { after: false }).perform();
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
