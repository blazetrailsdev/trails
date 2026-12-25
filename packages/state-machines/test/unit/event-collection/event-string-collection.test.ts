import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";

describe("EventStringCollectionTest", () => {
  let events: any;
  let open: any;

  beforeEach(() => {
    const machine: any = new Machine(newClass(), { namespace: "alarm" });
    events = new EventCollection(machine);
    events.append((open = new Event(machine, "enable")));
    machine.events.concat(events);
  });

  it("should index by name", () => {
    expect(events.get("enable", "name")).toEqualRuby(open);
  });

  it("should index by name by default", () => {
    expect(events.get("enable")).toEqualRuby(open);
  });

  it("should index by symbol name", () => {
    expect(events.get("enable")).toEqualRuby(open);
  });

  it("should index by qualified name", () => {
    expect(events.get("enable_alarm", "qualifiedName")).toEqualRuby(open);
  });

  it("should index by symbol qualified name", () => {
    expect(events.get("enable_alarm", "qualifiedName")).toEqualRuby(open);
  });
});
