import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionAfterBeingPerformedTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      saved: any = null;
      saveState: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        this.saveState = this.state;
        this.saved = true;
        return 1;
      }
    };
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
    result = await transition.perform();
  });

  it("should have empty args", () => {
    expect(transition.args).toHaveLength(0);
  });

  it("should have a result", () => {
    expect(transition.result).toEqual(1);
  });

  it("should be successful", () => {
    expect(result).toBeTruthy();
  });

  it("should change the current state", () => {
    expect(object.state).toEqual("idling");
  });

  it("should run the action", () => {
    expect(object.saved).toBeTruthy();
  });

  it("should run the action after saving the state", () => {
    expect(object.saveState).toEqual("idling");
  });
});
