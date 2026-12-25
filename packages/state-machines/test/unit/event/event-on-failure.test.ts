import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { EventOnFailureIntegration } from "../../files/integrations/event-on-failure-integration.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventOnFailureTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    Integrations.reset();
    Integrations.register(EventOnFailureIntegration);
    klass = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { integration: "event-on-failure-integration" });
    machine.state("parked");
    machine.events.append((event = new Event(machine, "ignite")));
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should invalidate the state", async () => {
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
    expect(transition.args).toHaveLength(0);
  });

  it("should pass args to failure callbacks", async () => {
    let callbackArgs: any = null;
    machine.afterFailure((...args: any[]) => {
      callbackArgs = args;
    });
    await event.fire(object, { foo: "bar" });
    const [localObject, transition]: any = callbackArgs;
    expect(localObject).toEqualRuby(object);
    expect(transition).not.toBeNull();
    expect(transition.args).toEqual([{ foo: "bar" }]);
  });
});
