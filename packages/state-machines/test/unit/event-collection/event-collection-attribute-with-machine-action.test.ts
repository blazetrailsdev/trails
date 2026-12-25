import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";
import { Transition } from "@blazetrails/state-machines/transition";

describe("EventCollectionAttributeWithMachineActionTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let ignite: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {}
    };
    machine = new Machine(klass, { initial: "parked", action: "save" });
    events = new EventCollection(machine);
    machine.state("parked", "idling");
    events.append((ignite = new Event(machine, "ignite")));
    machine.events.concat(events);
    object = new klass();
  });

  it("should not have transition if nil", async () => {
    object.stateEvent = null;
    expect(await events.attributeTransitionFor(object)).toBeNull();
  });

  it("should not have transition if empty", async () => {
    object.stateEvent = "";
    expect(await events.attributeTransitionFor(object)).toBeNull();
  });

  it("should have invalid transition if invalid event specified", async () => {
    object.stateEvent = "invalid";
    expect(await events.attributeTransitionFor(object)).toBeFalsy();
  });

  it("should have invalid transition if event cannot be fired", async () => {
    object.stateEvent = "ignite";
    expect(await events.attributeTransitionFor(object)).toBeFalsy();
  });

  it("should have valid transition if event can be fired", async () => {
    ignite.transition({ parked: "idling" });
    object.stateEvent = "ignite";
    expect(await events.attributeTransitionFor(object)).toBeInstanceOf(Transition);
  });

  it("should have valid transition if already defined in transition cache", async () => {
    let transition: any;
    ignite.transition({ parked: "idling" });
    object.stateEvent = null;
    object.stateEventTransition = transition = await ignite.transitionFor(object);
    expect(await events.attributeTransitionFor(object)).toEqualRuby(transition);
  });

  it("should use transition cache if both event and transition are present", async () => {
    let transition: any;
    ignite.transition({ parked: "idling" });
    object.stateEvent = "ignite";
    object.stateEventTransition = transition = await ignite.transitionFor(object);
    expect(await events.attributeTransitionFor(object)).toEqualRuby(transition);
  });
});
