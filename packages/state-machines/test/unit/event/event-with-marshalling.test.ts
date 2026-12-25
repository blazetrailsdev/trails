import { afterEach, beforeEach, describe, it } from "vitest";
import "../../test-helper.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { rbModDefineMethod, rbModRemoveMethod, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { Marshal } from "@blazetrails/ruby-compat/marshal";

describe("EventWithMarshallingTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        return true;
      }
    };
    constSet(TopLevel, "Example", klass);
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.events.append((event = new Event(machine, "ignite")));
    event.transition({ parked: "idling" });
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    rbModRemoveConst(TopLevel, "Example");
  });

  it("should marshal during before callbacks", async () => {
    machine.beforeTransition((localObject: any, _transition: any) => Marshal.dump(localObject));
    await event.fire(object);
  });

  it("should marshal during action", async () => {
    rbModRemoveMethod(klass, "save");
    rbModDefineMethod(klass, "save", function (this: any) {
      return Marshal.dump(this);
    });
    await event.fire(object);
  });

  it("should marshal during after callbacks", async () => {
    machine.afterTransition((localObject: any, _transition: any) => Marshal.dump(localObject));
    await event.fire(object);
  });
});
