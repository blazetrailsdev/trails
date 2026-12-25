import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithoutRunningActionTest", () => {
  let klass: any;
  let machine: any;
  let runAfter: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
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
    machine.afterTransition((_object: any) => (runAfter = true));
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
    result = await transition.perform(false);
  });

  it("should have empty args", () => {
    expect(transition.args).toHaveLength(0);
  });

  it("should not have a result", () => {
    expect(transition.result).toBeNull();
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should change the current state", () => {
    expect(object.state).toEqual("idling");
  });

  it("should not run the action", () => {
    expect(object.saved).toBeFalsy();
  });

  it("should run after callbacks", () => {
    expect(runAfter).toBeTruthy();
  });
});
