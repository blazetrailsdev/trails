import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel } from "./test-helper.js";

describe("MachineWithCallbacksTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model, { initial: "parked", integration: "active-model" });
    machine.otherStates("idling");
    machine.event("ignite");
    record = new model({ state: "parked" });
    transition = new Transition(record, machine, "ignite", "parked", "idling");
  });

  it("should run before callbacks", async () => {
    let called: any = false;
    machine.beforeTransition(() => {
      called = true;
    });
    await transition.perform();
    expect(called).toBeTruthy();
  });

  it("should pass record to before callbacks with one argument", async () => {
    let otherRecord: any = null;
    machine.beforeTransition((arg: any) => {
      otherRecord = arg;
    });
    await transition.perform();
    expect(otherRecord).toBe(record);
  });

  it("should pass record and transition to before callbacks with multiple arguments", async () => {
    let callbackArgs: any = null;
    machine.beforeTransition((...args: any[]) => {
      callbackArgs = args;
    });
    await transition.perform();
    expect(callbackArgs).toEqual([record, transition]);
  });

  it("should run before callbacks outside the context of the record", async () => {
    let context: any = null;
    machine.beforeTransition(function (this: any) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      context = this;
    });
    await transition.perform();
    expect(context).toEqual(undefined);
  });

  it("should run after callbacks", async () => {
    let called: any = false;
    machine.afterTransition(() => {
      called = true;
    });
    await transition.perform();
    expect(called).toBeTruthy();
  });

  it("should pass record to after callbacks with one argument", async () => {
    let otherRecord: any = null;
    machine.afterTransition((arg: any) => {
      otherRecord = arg;
    });
    await transition.perform();
    expect(otherRecord).toBe(record);
  });

  it("should pass record and transition to after callbacks with multiple arguments", async () => {
    let callbackArgs: any = null;
    machine.afterTransition((...args: any[]) => {
      callbackArgs = args;
    });
    await transition.perform();
    expect(callbackArgs).toEqual([record, transition]);
  });

  it("should run after callbacks outside the context of the record", async () => {
    let context: any = null;
    machine.afterTransition(function (this: any) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      context = this;
    });
    await transition.perform();
    expect(context).toEqual(undefined);
  });

  it("should run around callbacks", async () => {
    let beforeCalled: any = false;
    let afterCalled: any = false;
    let ensureCalled: any = 0;
    machine.aroundTransition(async (block: any) => {
      beforeCalled = true;
      try {
        await block();
      } finally {
        ensureCalled += 1;
      }
      afterCalled = true;
    });
    await transition.perform();
    expect(beforeCalled).toBeTruthy();
    expect(afterCalled).toBeTruthy();
    expect(ensureCalled).toEqual(1);
  });

  it("should include transition states in known states", () => {
    machine.beforeTransition({ to: "first_gear", do: () => {} });
    expect(machine.states.map((state: any) => state.name)).toEqual([
      "parked",
      "idling",
      "first_gear",
    ]);
  });

  it("should allow symbolic callbacks", async () => {
    let callbackArgs: any = null;
    record.afterIgnite = (...args: any[]) => {
      callbackArgs = args;
    };
    machine.beforeTransition("afterIgnite");
    await transition.perform();
    expect(callbackArgs).toEqual([transition]);
  });

  // PERMANENT-SKIP: the callback is a string of Ruby source
  it.skip("should allow string callbacks", async () => {
    machine.beforeTransition("@callback_result = [1, 2, 3]");
    await transition.perform();
    expect(record.callbackResult).toEqual([1, 2, 3]);
  });
});
