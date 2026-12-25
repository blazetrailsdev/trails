import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionCollectionWithTransactionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let inTransaction: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      runningTransaction: any = null;
      cancelledTransaction: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.withinTransaction = async function (this: any, localObject: any, block?: any) {
      localObject.runningTransaction = true;
      localObject.cancelledTransaction = (await block()) === false;
      return (localObject.runningTransaction = false);
    };
    object = new klass();
    transitions = new TransitionCollection(
      [new Transition(object, machine, "ignite", "parked", "idling")],
      { useTransactions: true },
    );
  });

  it("should run before callbacks within transaction", async () => {
    machine.beforeTransition((object: any) => (inTransaction = object.runningTransaction));
    await transitions.perform();
    expect(inTransaction).toBeTruthy();
  });

  it("should run action within transaction", async () => {
    await transitions.perform(() => (inTransaction = object.runningTransaction));
    expect(inTransaction).toBeTruthy();
  });

  it("should run after callbacks within transaction", async () => {
    machine.afterTransition((object: any) => (inTransaction = object.runningTransaction));
    await transitions.perform();
    expect(inTransaction).toBeTruthy();
  });

  it("should cancel the transaction on before halt", async () => {
    machine.beforeTransition(() => {
      kernelThrow(":halt");
    });
    await transitions.perform();
    expect(object.cancelledTransaction).toBeTruthy();
  });

  it("should cancel the transaction on action failure", async () => {
    await transitions.perform(() => false);
    expect(object.cancelledTransaction).toBeTruthy();
  });

  it("should not cancel the transaction on after halt", async () => {
    machine.afterTransition(() => {
      kernelThrow(":halt");
    });
    await transitions.perform();
    expect(object.cancelledTransaction).toBeFalsy();
  });
});
