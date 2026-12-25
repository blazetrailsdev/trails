import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionPartialInvalidTest", () => {
  let klass: any;
  let callbacks: any;
  let machine: any;
  let object: any;
  let transitions: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      ranTransaction: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    callbacks = [];
    machine = new Machine(klass, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.beforeTransition(() => callbacks.push("before"));
    machine.afterTransition(() => callbacks.push("after"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around_before");
      await block();
      return callbacks.push("around_after");
    });
    machine.withinTransaction = function (this: any, localObject: any) {
      return (localObject.ranTransaction = true);
    };
    object = new klass();
    transitions = new TransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
      false,
    ]);
  });

  it("should not store invalid values", () => {
    expect(transitions.length).toEqual(1);
  });

  it("should not succeed", async () => {
    expect(await transitions.perform()).toBeFalsy();
  });

  it("should not start transaction", () => {
    expect(object.ranTransaction).toBeFalsy();
  });

  it("should not run perform block", async () => {
    let ranBlock: any = false;
    await transitions.perform(() => {
      ranBlock = true;
    });
    expect(ranBlock).toBeFalsy();
  });

  it("should not run before callbacks", () => {
    expect(callbacks).not.toContainEqual("before");
  });

  it("should not persist states", () => {
    expect(object.state).toEqual("parked");
  });

  it("should not run after callbacks", () => {
    expect(callbacks).not.toContainEqual("after");
  });

  it("should not run around callbacks before yield", () => {
    expect(callbacks).not.toContainEqual("around_before");
  });

  it("should not run around callbacks after yield", () => {
    expect(callbacks).not.toContainEqual("around_after");
  });
});
