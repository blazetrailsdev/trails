import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionWithMixedCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let callbacks: any;
  let afterResult: any;
  let aroundResult: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should before and around callbacks in order defined", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around");
      return await block();
    });
    machine.beforeTransition(() => callbacks.push("before_2"));
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual(["before_1", "around", "before_2"]);
  });

  it("should run around callbacks before after callbacks", async () => {
    callbacks = [];
    machine.afterTransition(() => callbacks.push("after_1"));
    machine.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push("after_2");
    });
    machine.afterTransition(() => callbacks.push("after_3"));
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual(["after_2", "after_1", "after_3"]);
  });

  it("should have access to result for both after and around callbacks", async () => {
    machine.afterTransition(() => (afterResult = transition.result));
    machine.aroundTransition(async (block: any) => {
      await block();
      return (aroundResult = transition.result);
    });
    await transition.runCallbacks(() => ({ result: 1, success: true }));
    expect(afterResult).toEqual(1);
    expect(aroundResult).toEqual(1);
  });

  it("should not run further callbacks if before callback halts", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_1");
      await block();
      return callbacks.push("after_around_1");
    });
    machine.beforeTransition(() => {
      callbacks.push("before_2");
      kernelThrow(":halt");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks()).toBeFalsy();
    expect(callbacks).toEqual(["before_1", "before_around_1", "before_2"]);
  });

  it("should not run further callbacks if before yield halts", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition((_block: any) => {
      callbacks.push("before_around_1");
      kernelThrow(":halt");
    });
    machine.beforeTransition(() => {
      callbacks.push("before_2");
      kernelThrow(":halt");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks()).toBeFalsy();
    expect(callbacks).toEqual(["before_1", "before_around_1"]);
  });

  it("should not run further callbacks if around callback fails to yield", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition((_block: any) => callbacks.push("before_around_1"));
    machine.beforeTransition(() => {
      callbacks.push("before_2");
      kernelThrow(":halt");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks()).toBeFalsy();
    expect(callbacks).toEqual(["before_1", "before_around_1"]);
  });

  it("should not run further callbacks if after yield halts", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_1");
      await block();
      callbacks.push("after_around_1");
      kernelThrow(":halt");
    });
    machine.beforeTransition(() => callbacks.push("before_2"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => callbacks.push("after"));
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual([
      "before_1",
      "before_around_1",
      "before_2",
      "before_around_2",
      "after_around_2",
      "after_around_1",
    ]);
  });

  it("should not run further callbacks if after callback halts", async () => {
    callbacks = [];
    machine.beforeTransition(() => callbacks.push("before_1"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_1");
      await block();
      return callbacks.push("after_around_1");
    });
    machine.beforeTransition(() => callbacks.push("before_2"));
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_around_2");
      await block();
      return callbacks.push("after_around_2");
    });
    machine.afterTransition(() => {
      callbacks.push("after_1");
      kernelThrow(":halt");
    });
    machine.afterTransition(() => callbacks.push("after_2"));
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual([
      "before_1",
      "before_around_1",
      "before_2",
      "before_around_2",
      "after_around_2",
      "after_around_1",
      "after_1",
    ]);
  });
});
