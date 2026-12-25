import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineCollectionFireAttributesWithValidationsTest", () => {
  let klass: any;
  let machines: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.errors = [];
        this.initializeStateMachines?.();
      }
    };
    machines = new MachineCollection();
    machines.set(
      "state",
      (machine = new Machine(klass, "state", { initial: "parked", action: "save" })),
    );
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machine.invalidate = function (
      this: any,
      localObject: any,
      _attribute: any,
      message: any,
      values: any = [],
    ) {
      return (localObject.errors ??= []).push(this.generateMessage(message, values));
    };
    machine.reset = function (this: any, localObject: any) {
      return (localObject.errors = []);
    };
    object = new klass();
  });

  it("should invalidate if event is invalid", async () => {
    object.stateEvent = "invalid";
    await machines.transitions(object, "save");
    expect(object.errors).not.toHaveLength(0);
  });

  it("should invalidate if no transition exists", async () => {
    object.state = "idling";
    object.stateEvent = "ignite";
    await machines.transitions(object, "save");
    expect(object.errors).not.toHaveLength(0);
  });

  it("should not invalidate if transition exists", async () => {
    object.stateEvent = "ignite";
    await machines.transitions(object, "save");
    expect(object.errors).toHaveLength(0);
  });
});
