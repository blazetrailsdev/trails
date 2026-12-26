import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithCallbacksTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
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

  it("should run after callbacks if model callback added prior to state machine definition", async () => {
    const model: any = await newModel((klass: any) => {
      klass.afterSave(() => {
        return null;
      });
    });
    const machine: any = new Machine(model, { initial: "parked" });
    machine.otherStates("idling");
    machine.event("ignite");
    let afterCalled: any = false;
    machine.afterTransition(() => {
      afterCalled = true;
    });
    const record: any = new model({ state: "parked" });
    const transition: any = new Transition(record, machine, "ignite", "parked", "idling");
    await transition.perform();
    expect(afterCalled).toEqual(true);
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
    expect(1).toEqual(ensureCalled);
  });

  it("should include transition states in known states", () => {
    machine.beforeTransition({ to: "first_gear", do: () => {} });
    expect(machine.states.toA().map((state: any) => state.name)).toEqual([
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

  // PERMANENT-SKIP: Ruby-source strings are not evaluated
  it.skip("should allow string callbacks", async () => {
    machine.beforeTransition("@callback_result = [1, 2, 3]");
    await transition.perform();
    expect(record.callbackResult).toEqual([1, 2, 3]);
  });

  it("should run in expected order", async () => {
    const expected: any = [
      "before_transition",
      "before_validation",
      "after_validation",
      "before_save",
      "before_create",
      "after_create",
      "after_save",
      "after_transition",
    ];
    const callbacks: any = [];
    model.beforeValidation(() => {
      callbacks.push("before_validation");
    });
    model.afterValidation(() => {
      callbacks.push("after_validation");
    });
    model.beforeSave(() => {
      callbacks.push("before_save");
    });
    model.beforeCreate(() => {
      callbacks.push("before_create");
    });
    model.afterCreate(() => {
      callbacks.push("after_create");
    });
    model.afterSave(() => {
      callbacks.push("after_save");
    });
    model.afterCommit(() => {
      callbacks.push("after_commit");
    });
    expected.push("after_commit");
    machine.beforeTransition(() => {
      callbacks.push("before_transition");
    });
    machine.afterTransition(() => {
      callbacks.push("after_transition");
    });
    await transition.perform();
    expect(callbacks).toEqual(expected);
  });
});
