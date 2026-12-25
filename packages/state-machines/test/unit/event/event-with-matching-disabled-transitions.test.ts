import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithMatchingDisabledTransitionsTest", () => {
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
    event.transition({ parked: "idling" }, { if: () => false });
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should not be able to fire", async () => {
    expect(await event.canFire(object)).toBeFalsy();
  });

  it("should be able to fire with disabled guards", async () => {
    expect(await event.canFire(object, { guard: false })).toBeTruthy();
  });

  it("should not have a transition", async () => {
    expect(await event.transitionFor(object)).toBeNull();
  });

  it("should have a transition with disabled guards", async () => {
    expect(await event.transitionFor(object, { guard: false })).not.toBeNull();
  });

  it("should not fire", async () => {
    expect(await event.fire(object)).toBeFalsy();
  });

  it("should not change the current state", async () => {
    await event.fire(object);
    expect(object.state).toEqual("parked");
  });

  it("should invalidate the state", async () => {
    await event.fire(object);
    expect(object.errors).toEqual(['cannot transition via "ignite"']);
  });

  it("should invalidate with human event name", async () => {
    event.setHumanName("start");
    await event.fire(object);
    expect(object.errors).toEqual(['cannot transition via "start"']);
  });

  it("should invalid with human state name if specified", async () => {
    let event: any;
    const localKlass: any = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const machine: any = new Machine(localKlass, {
      integration: "custom",
      messages: { invalidTransition: 'cannot transition via "%s" from "%s"' },
    });
    const [parked, _idling]: any = machine.state("parked", "idling");
    parked.setHumanName("stopped");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" }, { if: () => false });
    const object: any = new klass();
    object.state = "parked";
    await event.fire(object);
    expect(object.errors).toEqual(['cannot transition via "ignite" from "stopped"']);
  });

  it("should reset existing error", async () => {
    object.errors = ["invalid"];
    await event.fire(object);
    expect(object.errors).toEqual(['cannot transition via "ignite"']);
  });

  it("should run failure callbacks", async () => {
    let callbackArgs: any = null;
    machine.afterFailure((...args: any[]) => {
      callbackArgs = args;
    });
    await event.fire(object);
    const [localObject, transition]: any = callbackArgs;
    expect(localObject).toEqualRuby(object);
    expect(transition).not.toBeNull();
    expect(transition.object).toEqualRuby(object);
    expect(transition.machine).toEqualRuby(machine);
    expect(transition.event).toEqual("ignite");
    expect(transition.fromName).toEqual("parked");
    expect(transition.toName).toEqual("parked");
  });
});
