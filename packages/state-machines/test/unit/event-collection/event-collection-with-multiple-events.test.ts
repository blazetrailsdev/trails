import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";

describe("EventCollectionWithMultipleEventsTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let park: any;
  let shiftDown: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    events = new EventCollection(machine);
    machine.state("first_gear");
    [park, shiftDown] = machine.event("park", "shift_down");
    events.append(park);
    park.transition({ first_gear: "parked" });
    events.append(shiftDown);
    shiftDown.transition({ first_gear: "parked" });
    machine.events.concat(events);
  });

  it("should only include all valid events for an object", async () => {
    const object: any = new klass();
    object.state = "first_gear";
    expect(await events.validFor(object)).toEqualRuby([park, shiftDown]);
  });
});
