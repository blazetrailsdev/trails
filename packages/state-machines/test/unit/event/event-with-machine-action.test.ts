import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithMachineActionTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      saved: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        return (this.saved = true);
      }
    };
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    object = new klass();
    object.state = "parked";
  });

  it("should run action on fire", async () => {
    await event.fire(object);
    expect(object.saved).toBeTruthy();
  });

  it("should not run action if configured to skip", async () => {
    await event.fire(object, false);
    expect(object.saved).toBeFalsy();
  });
});
