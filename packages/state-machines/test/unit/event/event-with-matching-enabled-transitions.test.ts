import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithMatchingEnabledTransitionsTest", () => {
  class Custom {
    static readonly [classModule] = true;
    invalidate(object: any, _attribute: any, message: any, values: any = []) {
      return (object.errors ??= []).push((this as any).generateMessage(message, values));
    }
    reset(object: any) {
      return (object.errors = []);
    }
  }
  include(Custom, Base);
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    Integrations.register(Custom);
    klass = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { integration: "custom" });
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    Integrations.reset();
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

  it("should fire", async () => {
    expect(await event.fire(object)).toBeTruthy();
  });

  it("should change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("idling");
  });

  it("should reset existing error", async () => {
    object.errors = ["invalid"];
    await event.fire(object);
    expect(object.errors).toHaveLength(0);
  });

  it("should not invalidate the state", async () => {
    await event.fire(object);
    expect(object.errors).toHaveLength(0);
  });

  it("should not be able to fire on reset", async () => {
    await event.reset();
    expect(await event.canFire(object)).toBeFalsy();
  });
});
