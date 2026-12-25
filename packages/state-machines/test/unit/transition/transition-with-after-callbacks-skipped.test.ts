import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("TransitionWithAfterCallbacksSkippedTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let run: any;
  let callbacks: any;
  let count: any;
  let aroundBeforeResult: any;
  let aroundAfterResult: any;
  let afterResult: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should run before callbacks", async () => {
    machine.beforeTransition(() => (run = true));
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(run).toBeTruthy();
  });

  it("should not run after callbacks", async () => {
    run = false;
    machine.afterTransition(() => (run = true));
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(run).toBeFalsy();
  });

  it("should not enter around callbacks", async () => {
    run = false;
    machine.aroundTransition(async (block: any) => {
      run = true;
      return await block();
    });
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(run).toBeFalsy();
    expect(transition.isPreviewed()).toBeTruthy();
  });

  it("should run every before callback once", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("first_before"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around_in");
      await block();
      return callbacks.push("around_out");
    });
    machine.beforeTransition(() => callbacks.push("second_before"));
    await transition.runCallbacks({ after: false });
    expect(callbacks).toEqual(["first_before", "second_before"]);
    await transition.runCallbacks();
    expect(callbacks).toEqual(["first_before", "second_before", "around_in", "around_out"]);
  });

  it("should not run around callbacks after yield", async () => {
    run = false;
    machine.aroundTransition(async (block: any) => {
      await block();
      return (run = true);
    });
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(run).toBeFalsy();
  });

  it("should continue around transition execution on second call", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_1");
      await block();
      return callbacks.push("after_around_1");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(callbacks).toHaveLength(0);
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual([
      "before_around_1",
      "before_around_2",
      "after_around_2",
      "after_around_1",
      "after",
    ]);
  });

  it("should not run further callbacks if halted during continue around transition", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_1");
      await block();
      return callbacks.push("after_around_1");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      callbacks.push("after_around_2");
      kernelThrow(":halt");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks({ after: false })).toBeTruthy();
    expect(callbacks).toHaveLength(0);
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual(["before_around_1", "before_around_2", "after_around_2"]);
  });

  it("should not be able to continue twice", async () => {
    count = 0;
    machine.aroundTransition(async (block: any) => {
      await block();
      return (count += 1);
    });
    machine.afterTransition(() => (count += 1));
    await transition.runCallbacks({ after: false });
    for (let i = 0; i < 2; i += 1) {
      expect(await transition.runCallbacks()).toBeTruthy();
      expect(count).toEqual(2);
    }
  });

  it("should not be able to continue again after halted", async () => {
    count = 0;
    machine.aroundTransition(async (block: any) => {
      await block();
      count += 1;
      kernelThrow(":halt");
    });
    machine.afterTransition(() => (count += 1));
    await transition.runCallbacks({ after: false });
    for (let i = 0; i < 2; i += 1) {
      expect(await transition.runCallbacks()).toBeTruthy();
      expect(count).toEqual(1);
    }
  });

  it("should have access to result after continued", async () => {
    machine.aroundTransition(async (block: any) => {
      aroundBeforeResult = transition.result;
      await block();
      return (aroundAfterResult = transition.result);
    });
    machine.afterTransition(() => (afterResult = transition.result));
    await transition.runCallbacks({ after: false });
    await transition.runCallbacks(() => ({ result: 1 }));
    expect(aroundBeforeResult).toBeNull();
    expect(aroundAfterResult).toEqual(1);
    expect(afterResult).toEqual(1);
  });

  it("should raise exceptions during around callbacks after yield in second execution", async () => {
    machine.aroundTransition(async (block: any) => {
      await block();
      return raise(new ArgumentError());
    });
    await transition.runCallbacks({ after: false });
    await expect(
      (async () => {
        await transition.runCallbacks();
      })(),
    ).rejects.toThrow(ArgumentError);
  });
});
