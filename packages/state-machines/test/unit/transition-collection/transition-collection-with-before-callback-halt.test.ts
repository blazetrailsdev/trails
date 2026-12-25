import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithBeforeCallbackHaltTest", () => {
  let klass: any;
  let beforeCount: any;
  let afterCount: any;
  let machine: any;
  let object: any;
  let transitions: any;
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
    beforeCount = 0;
    afterCount = 0;
    machine = new Machine(klass, { initial: "parked", action: "save" });
    machine.state("idling");
    machine.event("ignite");
    machine.beforeTransition(() => {
      beforeCount += 1;
      kernelThrow(":halt");
    });
    machine.beforeTransition(() => (beforeCount += 1));
    machine.afterTransition(() => (afterCount += 1));
    machine.aroundTransition(async (block: any) => {
      beforeCount += 1;
      await block();
      return (afterCount += 1);
    });
    object = new klass();
    transitions = new TransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
    result = await transitions.perform();
  });

  it("should not succeed", () => {
    expect(result).toBeFalsy();
  });

  it("should not persist state", () => {
    expect(object.state).toEqual("parked");
  });

  it("should not run action", () => {
    expect(object.saved).toBeFalsy();
  });

  it("should not run further before callbacks", () => {
    expect(beforeCount).toEqual(1);
  });

  it("should not run after callbacks", () => {
    expect(afterCount).toEqual(0);
  });
});
