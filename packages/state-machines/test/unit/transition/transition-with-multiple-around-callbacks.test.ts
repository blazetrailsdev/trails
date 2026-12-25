import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionWithMultipleAroundCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let callbacks: any;
  let beforeResult1: any;
  let afterResult1: any;
  let beforeResult2: any;
  let afterResult2: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should before yield in the order they were defined", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      callbacks.push(1);
      return await block();
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push(2);
      return await block();
    });
    await transition.runCallbacks();
    expect(callbacks).toEqual([1, 2]);
  });

  it("should before yield multiple methods in the order they were defined", async () => {
    callbacks = [];
    machine.aroundTransition(
      async (block: any) => {
        callbacks.push(1);
        return await block();
      },
      async (block: any) => {
        callbacks.push(2);
        return await block();
      },
    );
    machine.aroundTransition(
      async (block: any) => {
        callbacks.push(3);
        return await block();
      },
      async (block: any) => {
        callbacks.push(4);
        return await block();
      },
    );
    await transition.runCallbacks();
    expect(callbacks).toEqual([1, 2, 3, 4]);
  });

  it("should after yield in the reverse order they were defined", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push(1);
    });
    machine.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push(2);
    });
    await transition.runCallbacks();
    expect(callbacks).toEqual([2, 1]);
  });

  it("should after yield multiple methods in the reverse order they were defined", async () => {
    callbacks = [];
    machine.aroundTransition(
      async (block: any) => {
        await block();
        return callbacks.push(1);
      },
      async (block: any) => {
        await block();
        return callbacks.push(2);
      },
    );
    machine.aroundTransition(
      async (block: any) => {
        await block();
        return callbacks.push(3);
      },
      async (block: any) => {
        await block();
        return callbacks.push(4);
      },
    );
    await transition.runCallbacks();
    expect(callbacks).toEqual([4, 3, 2, 1]);
  });

  it("should run block between callback", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_1");
      await block();
      return callbacks.push("after_1");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push("before_2");
      await block();
      return callbacks.push("after_2");
    });
    await transition.runCallbacks(() => {
      callbacks.push("within");
      return { success: true };
    });
    expect(callbacks).toEqual(["before_1", "before_2", "within", "after_2", "after_1"]);
  });

  it("should have access to result after yield", async () => {
    machine.aroundTransition(async (block: any) => {
      beforeResult1 = transition.result;
      await block();
      return (afterResult1 = transition.result);
    });
    machine.aroundTransition(async (block: any) => {
      beforeResult2 = transition.result;
      await block();
      return (afterResult2 = transition.result);
    });
    await transition.runCallbacks(() => ({ result: 1, success: true }));
    expect(beforeResult1).toBeNull();
    expect(beforeResult2).toBeNull();
    expect(afterResult1).toEqual(1);
    expect(afterResult2).toEqual(1);
  });

  it("should fail if any before yield halted", async () => {
    machine.aroundTransition((block: any) => block());
    machine.aroundTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transition.runCallbacks()).toBeFalsy();
  });

  it("should not continue around callbacks if before yield halted", async () => {
    callbacks = [];
    machine.aroundTransition(() => {
      callbacks.push(1);
      kernelThrow(":halt");
    });
    machine.aroundTransition(async (block: any) => {
      callbacks.push(2);
      await block();
      return callbacks.push(3);
    });
    expect(await transition.runCallbacks()).toBeFalsy();
    expect(callbacks).toEqual([1]);
  });

  it("should not continue around callbacks if later before yield halted", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push(1);
    });
    machine.aroundTransition(() => {
      kernelThrow(":halt");
    });
    await transition.runCallbacks();
    expect(callbacks).toHaveLength(0);
  });

  it("should not run further callbacks if after yield halted", async () => {
    callbacks = [];
    machine.aroundTransition(async (block: any) => {
      await block();
      return callbacks.push(1);
    });
    machine.aroundTransition(async (block: any) => {
      await block();
      kernelThrow(":halt");
    });
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toHaveLength(0);
  });

  it("should fail if any fail to yield", async () => {
    callbacks = [];
    machine.aroundTransition(() => callbacks.push(1));
    machine.aroundTransition(async (block: any) => {
      callbacks.push(2);
      await block();
      return callbacks.push(3);
    });
    expect(await transition.runCallbacks()).toBeFalsy();
    expect(callbacks).toEqual([1]);
  });
});
