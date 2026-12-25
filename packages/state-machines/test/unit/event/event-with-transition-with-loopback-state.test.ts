import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { LoopbackMatcher } from "@blazetrails/state-machines/matcher";

describe("EventWithTransitionWithLoopbackStateTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked");
    machine.events.append((event = new Event(machine, "park")));
    event.transition({ from: "parked", to: LoopbackMatcher.instance() });
    object = new klass();
    object.state = "parked";
  });

  it("should be able to fire", async () => {
    expect(await event.canFire(object)).toBeTruthy();
  });

  it("should have a transition", async () => {
    const transition: any = await event.transitionFor(object);
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("parked");
    expect(transition.event).toEqual("park");
  });

  it("should fire", async () => {
    expect(await event.fire(object)).toBeTruthy();
  });

  it("should not change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("parked");
  });
});
