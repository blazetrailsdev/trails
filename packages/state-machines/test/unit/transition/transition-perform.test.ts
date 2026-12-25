import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionPerformTest", () => {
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

  it("should run action with true", async () => {
    await transition.perform(true);
    expect(object.saved).toBeTruthy();
  });

  it("should not run action with false", async () => {
    await transition.perform(false);
    expect(object.saved).toBeFalsy();
  });

  it("should run action with run action true", async () => {
    await transition.perform({ runAction: true });
    expect(object.saved).toBeTruthy();
  });

  it("should not run action with run action false", async () => {
    await transition.perform({ runAction: false });
    expect(object.saved).toBeFalsy();
  });

  it("should run action by default", async () => {
    await transition.perform();
    expect(object.saved).toBeTruthy();
  });
});
