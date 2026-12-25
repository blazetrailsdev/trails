import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithoutTransactionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transitions: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      ranTransaction: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.withinTransaction = function (this: any, localObject: any) {
      return (localObject.ranTransaction = true);
    };
    object = new klass();
    transitions = new TransitionCollection(
      [new Transition(object, machine, "ignite", "parked", "idling")],
      { useTransactions: false },
    );
    await transitions.perform();
  });

  it("should not run within transaction", () => {
    expect(object.ranTransaction).toBeFalsy();
  });
});
