import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";
import { Transition } from "@blazetrails/state-machines/transition";

describe("EventCollectionAttributeWithNamespacedMachineTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let disable: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {}
    };
    machine = new Machine(klass, { namespace: "alarm", initial: "active", action: "save" });
    events = new EventCollection(machine);
    machine.state("active", "off");
    events.append((disable = new Event(machine, "disable")));
    machine.events.concat(events);
    object = new klass();
  });

  it("should not have transition if nil", async () => {
    object.stateEvent = null;
    expect(await events.attributeTransitionFor(object)).toBeNull();
  });

  it("should have invalid transition if event cannot be fired", async () => {
    object.stateEvent = "disable";
    expect(await events.attributeTransitionFor(object)).toBeFalsy();
  });

  it("should have valid transition if event can be fired", async () => {
    disable.transition({ active: "off" });
    object.stateEvent = "disable";
    expect(await events.attributeTransitionFor(object)).toBeInstanceOf(Transition);
  });
});
