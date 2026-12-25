import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithoutMatchingTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    object = new klass();
    object.state = "idling";
  });

  it("should not be able to fire", async () => {
    expect(await event.canFire(object)).toBeFalsy();
  });

  it("should be able to fire with custom from state", async () => {
    expect(await event.canFire(object, { from: "parked" })).toBeTruthy();
  });

  it("should not have a transition", async () => {
    expect(await event.transitionFor(object)).toBeNull();
  });

  it("should have a transition with custom from state", async () => {
    expect(await event.transitionFor(object, { from: "parked" })).not.toBeNull();
  });

  it("should not fire", async () => {
    expect(await event.fire(object)).toBeFalsy();
  });

  it("should not change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("idling");
  });
});
