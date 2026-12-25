import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { BlacklistMatcher } from "@blazetrails/state-machines/matcher";

describe("EventWithTransitionWithBlacklistedToStateTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    machine.state("parked", "idling", "first_gear", "second_gear");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ from: "parked", to: new BlacklistMatcher(["parked", "idling"]) });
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
    expect(transition.to).toEqual("first_gear");
    expect(transition.event).toEqual("ignite");
  });

  it("should allow loopback first when possible", async () => {
    event.transition({ from: "second_gear", to: new BlacklistMatcher(["parked", "idling"]) });
    object.state = "second_gear";
    const transition: any = await event.transitionFor(object);
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("second_gear");
    expect(transition.to).toEqual("second_gear");
    expect(transition.event).toEqual("ignite");
  });

  it("should allow specific transition selection using to", async () => {
    const transition: any = await event.transitionFor(object, {
      from: "parked",
      to: "second_gear",
    });
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("second_gear");
    expect(transition.event).toEqual("ignite");
  });

  it("should not allow transition selection if not matching", async () => {
    const transition: any = await event.transitionFor(object, { from: "parked", to: "parked" });
    expect(transition).toBeNull();
  });

  it("should fire", async () => {
    expect(await event.fire(object)).toBeTruthy();
  });

  it("should change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("first_gear");
  });
});
