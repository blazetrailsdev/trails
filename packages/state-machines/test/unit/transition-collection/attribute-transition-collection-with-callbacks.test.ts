import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("AttributeTransitionCollectionWithCallbacksTest", () => {
  let klass: any;
  let state: any;
  let status: any;
  let object: any;
  let transitions: any;
  let stateTransition: any;
  let statusTransition: any;
  let beforeStateEvent: any;
  let aroundStateEvent: any;
  let stateEvent: any;
  let afterStateEvent: any;
  let stateEventTransition: any;
  let afterStateEventTransition: any;
  let aroundStateEventTransition: any;

  beforeEach(() => {
    klass = newClass();
    state = new Machine(klass, { initial: "parked", action: "save" });
    state.state("idling");
    state.event("ignite");
    status = new Machine(klass, "status", { initial: "first_gear", action: "save" });
    status.state("second_gear");
    status.event("shift_up");
    object = new klass();
    transitions = new AttributeTransitionCollection([
      (stateTransition = new Transition(object, state, "ignite", "parked", "idling")),
      (statusTransition = new Transition(object, status, "shift_up", "first_gear", "second_gear")),
    ]);
  });

  it("should not have events during before callbacks", async () => {
    state.beforeTransition(
      (object: any, _transition: any) => (beforeStateEvent = object.stateEvent),
    );
    state.aroundTransition(async (object: any, _transition: any, block: any) => {
      aroundStateEvent = object.stateEvent;
      return await block();
    });
    await transitions.perform();
    expect(beforeStateEvent).toBeNull();
    expect(aroundStateEvent).toBeNull();
  });

  it("should not have events during action", async () => {
    await transitions.perform(() => (stateEvent = object.stateEvent));
    expect(stateEvent).toBeNull();
  });

  it("should not have events during after callbacks", async () => {
    state.afterTransition((object: any, _transition: any) => (afterStateEvent = object.stateEvent));
    state.aroundTransition(async (object: any, _transition: any, block: any) => {
      await block();
      return (aroundStateEvent = object.stateEvent);
    });
    await transitions.perform();
    expect(afterStateEvent).toBeNull();
    expect(aroundStateEvent).toBeNull();
  });

  it("should not have event transitions during before callbacks", async () => {
    state.beforeTransition(
      (object: any, _transition: any) => (stateEventTransition = object.stateEventTransition),
    );
    await transitions.perform();
    expect(stateEventTransition).toBeNull();
  });

  it("should not have event transitions during action", async () => {
    await transitions.perform(() => (stateEventTransition = object.stateEventTransition));
    expect(stateEventTransition).toBeNull();
  });

  it("should not have event transitions during after callbacks", async () => {
    state.afterTransition(
      (object: any, _transition: any) => (afterStateEventTransition = object.stateEventTransition),
    );
    state.aroundTransition(async (object: any, _transition: any, block: any) => {
      await block();
      return (aroundStateEventTransition = object.stateEventTransition);
    });
    await transitions.perform();
    expect(afterStateEventTransition).toBeNull();
    expect(aroundStateEventTransition).toBeNull();
  });
});
