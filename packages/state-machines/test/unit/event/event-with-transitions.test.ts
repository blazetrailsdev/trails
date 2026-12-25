import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let event: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    event.transition({ first_gear: "idling" });
  });

  it("should include all transition states in known states", () => {
    expect(event.knownStates).toEqual(["parked", "idling", "first_gear"]);
  });

  it("should include new transition states after calling known states", () => {
    void event.knownStates;
    event.transition({ stalled: "idling" });
    expect(event.knownStates).toEqual(["parked", "idling", "first_gear", "stalled"]);
  });

  it("should clear known states on reset", async () => {
    await event.reset();
    expect(event.knownStates).toHaveLength(0);
  });

  it("should use pretty inspect", () => {
    expect(event.inspect()).toMatch(
      "#<StateMachines::Event name=:ignite transitions=[:parked => :idling, :first_gear => :idling]>",
    );
  });
});
