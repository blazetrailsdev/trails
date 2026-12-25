import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithEventsWithTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let event: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    event = machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
      event.transition({ stalled: "idling" });
    });
  });

  it("should have events", () => {
    expect(machine.events.toA()).toEqualRuby([event]);
  });

  it("should track states defined in event transitions", () => {
    expect(machine.states.map((state: any) => state.name)).toEqual(["parked", "idling", "stalled"]);
  });

  it("should not duplicate states defined in multiple event transitions", () => {
    machine.event("park", (event: any) => event.transition({ idling: "parked" }));
    expect(machine.states.map((state: any) => state.name)).toEqual(["parked", "idling", "stalled"]);
  });

  it("should track state from new events", () => {
    machine.event("shift_up", (event: any) => event.transition({ idling: "first_gear" }));
    expect(machine.states.map((state: any) => state.name)).toEqual([
      "parked",
      "idling",
      "stalled",
      "first_gear",
    ]);
  });
});
