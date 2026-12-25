import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithAfterCallbackHaltTest", () => {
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
    machine.beforeTransition(() => (beforeCount += 1));
    machine.afterTransition(() => {
      afterCount += 1;
      kernelThrow(":halt");
    });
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

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should persist state", () => {
    expect(object.state).toEqual("idling");
  });

  it("should run before callbacks", () => {
    expect(beforeCount).toEqual(2);
  });

  it("should not run further after callbacks", () => {
    expect(afterCount).toEqual(2);
  });
});
