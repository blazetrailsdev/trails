import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithoutTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.events.append((event = new Event(machine, "ignite")));
    object = new klass();
  });

  it("should not be able to fire", async () => {
    expect(await event.canFire(object)).toBeFalsy();
  });

  it("should not have a transition", async () => {
    expect(await event.transitionFor(object)).toBeNull();
  });

  it("should not fire", async () => {
    expect(await event.fire(object)).toBeFalsy();
  });

  it("should not change the current state", async () => {
    await event.fire(object);
    expect(object.state).toBeNull();
  });
});
