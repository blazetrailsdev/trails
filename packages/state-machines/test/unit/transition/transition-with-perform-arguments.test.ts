import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithPerformArgumentsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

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
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should have arguments", async () => {
    await transition.perform(1, 2);
    expect(transition.args).toEqual([1, 2]);
    expect(object.saved).toBeTruthy();
  });

  it("should not include run action in arguments", async () => {
    await transition.perform(1, 2, false);
    expect(transition.args).toEqual([1, 2]);
    expect(object.saved).toBeFalsy();
  });
});
