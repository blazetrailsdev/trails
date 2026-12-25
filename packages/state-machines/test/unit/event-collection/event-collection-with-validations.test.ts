import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { EventCollection } from "@blazetrails/state-machines/event-collection";
import { Event } from "@blazetrails/state-machines/event";

describe("EventCollectionWithValidationsTest", () => {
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
  let events: any;
  let parked: any;
  let idling: any;
  let ignite: any;
  let object: any;

  beforeEach(() => {
    Integrations.register(Custom);
    klass = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.errors = [];
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked", action: "save", integration: "custom" });
    events = new EventCollection(machine);
    [parked, idling] = machine.state("parked", "idling");
    events.append((ignite = new Event(machine, "ignite")));
    machine.events.concat(events);
    object = new klass();
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should invalidate if invalid event specified", async () => {
    object.stateEvent = "invalid";
    await events.attributeTransitionFor(object, true);
    expect(object.errors).toEqual(["is invalid"]);
  });

  it("should invalidate if event cannot be fired", async () => {
    object.state = "idling";
    object.stateEvent = "ignite";
    await events.attributeTransitionFor(object, true);
    expect(object.errors).toEqual(["cannot transition when idling"]);
  });

  it("should invalidate with human name if invalid event specified", async () => {
    idling.setHumanName("waiting");
    object.state = "idling";
    object.stateEvent = "ignite";
    await events.attributeTransitionFor(object, true);
    expect(object.errors).toEqual(["cannot transition when waiting"]);
  });

  it("should not invalidate event can be fired", async () => {
    ignite.transition({ parked: "idling" });
    object.stateEvent = "ignite";
    await events.attributeTransitionFor(object, true);
    expect(object.errors).toHaveLength(0);
  });
});
