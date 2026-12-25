import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithActionTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {}
    };
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should have an action", () => {
    expect(transition.action).toEqual("save");
  });

  it("should not have a result", () => {
    expect(transition.result).toBeNull();
  });
});
