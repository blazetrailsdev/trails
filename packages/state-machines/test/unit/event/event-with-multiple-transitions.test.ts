import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("EventWithMultipleTransitionsTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ idling: "idling" });
    event.transition({ parked: "idling" });
    event.transition({ parked: "parked" });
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
    expect(transition.to).toEqual("idling");
    expect(transition.event).toEqual("ignite");
  });

  it("should allow specific transition selection using from", async () => {
    const transition: any = await event.transitionFor(object, { from: "idling" });
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("idling");
    expect(transition.to).toEqual("idling");
    expect(transition.event).toEqual("ignite");
  });

  it("should allow specific transition selection using to", async () => {
    const transition: any = await event.transitionFor(object, { from: "parked", to: "parked" });
    expect(transition).not.toBeNull();
    expect(transition.from).toEqual("parked");
    expect(transition.to).toEqual("parked");
    expect(transition.event).toEqual("ignite");
  });

  it("should not allow specific transition selection using on", async () => {
    const exception: any = await assertRaises(ArgumentError, async () => {
      await event.transitionFor(object, { on: "park" });
    });
    expect(exception.message).toEqual("Unknown key: :on. Valid keys are: :from, :to, :guard");
  });

  it("should fire", async () => {
    expect(await event.fire(object)).toBeTruthy();
  });

  it("should change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("idling");
  });
});
