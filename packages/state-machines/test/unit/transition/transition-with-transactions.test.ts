import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithTransactionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let result: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      result: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      static runningTransaction: any = null;
      save() {
        this.result = (this.constructor as any).runningTransaction;
        return true;
      }
    };
    machine = new Machine(klass, { action: "save" });
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
    machine.withinTransaction = async function (this: any, localObject: any, block?: any) {
      this.ownerClass.runningTransaction = localObject;
      await block();
      return (this.ownerClass.runningTransaction = false);
    };
  });

  it("should run blocks within transaction for object", async () => {
    await transition.withinTransaction(() => (result = klass.runningTransaction));
    expect(result).toEqualRuby(object);
  });
});
