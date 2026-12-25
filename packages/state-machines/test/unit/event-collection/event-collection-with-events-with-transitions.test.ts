import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";
import { Transition } from "@blazetrails/state-machines/transition";

describe("EventCollectionWithEventsWithTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let events: any;
  let ignite: any;
  let park: any;
  let shiftUp: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    events = new EventCollection(machine);
    machine.state("idling", "first_gear");
    events.append((ignite = new Event(machine, "ignite")));
    ignite.transition({ parked: "idling" });
    events.append((park = new Event(machine, "park")));
    park.transition({ idling: "parked" });
    events.append((shiftUp = new Event(machine, "shift_up")));
    shiftUp.transition({ parked: "first_gear" });
    shiftUp.transition({ idling: "first_gear" }, { if: () => false });
    machine.events.concat(events);
    object = new klass();
  });

  it("should find valid events based on current state", async () => {
    expect(await events.validFor(object)).toEqualRuby([ignite, shiftUp]);
  });

  it("should filter valid events by from state", async () => {
    expect(await events.validFor(object, { from: "idling" })).toEqualRuby([park]);
  });

  it("should filter valid events by to state", async () => {
    expect(await events.validFor(object, { to: "first_gear" })).toEqualRuby([shiftUp]);
  });

  it("should filter valid events by event", async () => {
    expect(await events.validFor(object, { on: "ignite" })).toEqualRuby([ignite]);
  });

  it("should filter valid events by multiple requirements", async () => {
    expect(await events.validFor(object, { from: "idling", to: "first_gear" })).toHaveLength(0);
  });

  it("should allow finding valid events without guards", async () => {
    expect(
      await events.validFor(object, { from: "idling", to: "first_gear", guard: false }),
    ).toEqualRuby([shiftUp]);
  });

  it("should find valid transitions based on current state", async () => {
    expect(await events.transitionsFor(object)).toEqualRuby([
      new Transition(object, machine, "ignite", "parked", "idling"),
      new Transition(object, machine, "shift_up", "parked", "first_gear"),
    ]);
  });

  it("should filter valid transitions by from state", async () => {
    expect(await events.transitionsFor(object, { from: "idling" })).toEqualRuby([
      new Transition(object, machine, "park", "idling", "parked"),
    ]);
  });

  it("should filter valid transitions by to state", async () => {
    expect(await events.transitionsFor(object, { to: "first_gear" })).toEqualRuby([
      new Transition(object, machine, "shift_up", "parked", "first_gear"),
    ]);
  });

  it("should filter valid transitions by event", async () => {
    expect(await events.transitionsFor(object, { on: "ignite" })).toEqualRuby([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
  });

  it("should filter valid transitions by multiple requirements", async () => {
    expect(await events.transitionsFor(object, { from: "idling", to: "first_gear" })).toHaveLength(
      0,
    );
  });

  it("should allow finding valid transitions without guards", async () => {
    expect(
      await events.transitionsFor(object, { from: "idling", to: "first_gear", guard: false }),
    ).toEqualRuby([new Transition(object, machine, "shift_up", "idling", "first_gear")]);
  });
});
