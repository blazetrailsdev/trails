import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";

describe("EventCollectionByDefaultTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    events = new EventCollection(machine);
    object = new klass();
  });

  it("should not have any nodes", () => {
    expect(events.length).toEqual(0);
  });

  it("should have a machine", () => {
    expect(events.machine).toEqualRuby(machine);
  });

  it("should not have any valid events for an object", async () => {
    expect(await events.validFor(object)).toHaveLength(0);
  });

  it("should not have any transitions for an object", async () => {
    expect(await events.transitionsFor(object)).toHaveLength(0);
  });
});
