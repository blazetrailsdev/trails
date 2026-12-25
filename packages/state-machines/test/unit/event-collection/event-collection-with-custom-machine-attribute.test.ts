import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";
import { Transition } from "@blazetrails/state-machines/transition";

describe("EventCollectionWithCustomMachineAttributeTest", () => {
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
    machine = new Machine(klass, "state", {
      attribute: "state_id",
      initial: "parked",
      action: "save",
    });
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

  it("should have valid transition if event can be fired", async () => {
    ignite.transition({ parked: "idling" });
    object.stateEvent = "ignite";
    expect(await events.attributeTransitionFor(object)).toBeInstanceOf(Transition);
  });
});
