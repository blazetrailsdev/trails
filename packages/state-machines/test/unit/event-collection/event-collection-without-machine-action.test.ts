import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";

describe("EventCollectionWithoutMachineActionTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    events = new EventCollection(machine);
    events.append(new Event(machine, "ignite"));
    machine.events.concat(events);
    object = new klass();
  });

  it("should not have an attribute transition", async () => {
    expect(await events.attributeTransitionFor(object)).toBeNull();
  });
});
