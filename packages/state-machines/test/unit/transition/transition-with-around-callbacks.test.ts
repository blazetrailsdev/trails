import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("TransitionWithAroundCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let runBefore: any;
  let runAfter: any;
  let count: any;
  let args: any;
  let callbacks: any;
  let beforeResult: any;
  let afterResult: any;
  let beforeCount: any;
  let afterCount: any;
  let beforeRun: any;
  let afterRun: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should run around callbacks", async () => {
    machine.aroundTransition(async (_object: any, _transition: any, block: any) => {
      runBefore = true;
      await block();
      return (runAfter = true);
    });
    const result: any = await transition.runCallbacks();
    expect(result).toBeTruthy();
    expect(runBefore).toBeTruthy();
    expect(runAfter).toBeTruthy();
  });

  it("should only run those that match transition context", async () => {
    count = 0;
    const callback: any = async (_object: any, _transition: any, block: any) => {
      count += 1;
      return await block();
    };
    machine.aroundTransition({ from: "parked", to: "idling", on: "park", do: callback });
    machine.aroundTransition({ from: "parked", to: "parked", on: "park", do: callback });
    machine.aroundTransition({ from: "parked", to: "idling", on: "ignite", do: callback });
    machine.aroundTransition({ from: "idling", to: "idling", on: "park", do: callback });
    await transition.runCallbacks();
    expect(count).toEqual(1);
  });

  it("should pass transition as argument", async () => {
    machine.aroundTransition(async (...localArgs: any[]) => {
      const block: any = localArgs.pop();
      args = localArgs;
      return await block();
    });
    await transition.runCallbacks();
    expect(args).toEqualRuby([object, transition]);
  });

  it("should run block between callback", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before");
      await block();
      return callbacks.push("after");
    });
    await transition.runCallbacks(() => {
      callbacks.push("within");
      return { success: true };
    });
    expect(callbacks).toEqual(["before", "within", "after"]);
  });

  it("should have access to result after yield", async () => {
    machine.aroundTransition(async (block: any) => {
      beforeResult = transition.result;
      await block();
      return (afterResult = transition.result);
    });
    await transition.runCallbacks(() => ({ result: 1, success: true }));
    expect(beforeResult).toBeNull();
    expect(afterResult).toEqual(1);
  });

  it("should catch before yield halts", async () => {
    machine.aroundTransition(() => {
      kernelThrow(":halt");
    });
    const result: any = await transition.runCallbacks();
    expect(result).toBeFalsy();
  });

  it("should catch after yield halts", async () => {
    machine.aroundTransition(async (block: any) => {
      await block();
      kernelThrow(":halt");
    });
    const result: any = await transition.runCallbacks();
    expect(result).toBeTruthy();
  });

  it("should not catch before yield", async () => {
    machine.aroundTransition(() => raise(new ArgumentError()));
    await expect(
      (async () => {
        await transition.runCallbacks();
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("should not catch after yield", async () => {
    machine.aroundTransition(async (block: any) => {
      await block();
      return raise(new ArgumentError());
    });
    await expect(
      (async () => {
        await transition.runCallbacks();
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("should fail if not yielded", async () => {
    machine.aroundTransition(() => {});
    const result: any = await transition.runCallbacks();
    expect(result).toBeFalsy();
  });

  it("should not be able to run twice", async () => {
    beforeCount = 0;
    afterCount = 0;
    machine.aroundTransition(async (block: any) => {
      beforeCount += 1;
      await block();
      return (afterCount += 1);
    });
    await transition.runCallbacks();
    await transition.runCallbacks();
    expect(beforeCount).toEqual(1);
    expect(afterCount).toEqual(1);
  });

  it("should be able to run again after resetting", async () => {
    beforeCount = 0;
    afterCount = 0;
    machine.aroundTransition(async (block: any) => {
      beforeCount += 1;
      await block();
      return (afterCount += 1);
    });
    await transition.runCallbacks();
    await transition.reset();
    await transition.runCallbacks();
    expect(beforeCount).toEqual(2);
    expect(afterCount).toEqual(2);
  });

  it("should succeed if block result is false", async () => {
    machine.aroundTransition(async (block: any) => {
      beforeRun = true;
      await block();
      return (afterRun = true);
    });
    expect(await transition.runCallbacks(() => ({ success: true, result: false }))).toBeTruthy();
    expect(beforeRun).toBeTruthy();
    expect(afterRun).toBeTruthy();
  });

  it("should succeed if block result is true", async () => {
    machine.aroundTransition(async (block: any) => {
      beforeRun = true;
      await block();
      return (afterRun = true);
    });
    expect(await transition.runCallbacks(() => ({ success: true, result: true }))).toBeTruthy();
    expect(beforeRun).toBeTruthy();
    expect(afterRun).toBeTruthy();
  });

  it("should only run before if block success is false", async () => {
    afterRun = false;
    machine.aroundTransition(async (block: any) => {
      beforeRun = true;
      await block();
      return (afterRun = true);
    });
    expect(await transition.runCallbacks(() => ({ success: false }))).toBeTruthy();
    expect(beforeRun).toBeTruthy();
    expect(afterRun).toBeFalsy();
  });

  it("should succeed if block success is false", async () => {
    machine.aroundTransition(async (block: any) => {
      beforeRun = true;
      await block();
      return (afterRun = true);
    });
    expect(await transition.runCallbacks(() => ({ success: true }))).toBeTruthy();
    expect(beforeRun).toBeTruthy();
    expect(afterRun).toBeTruthy();
  });
});
