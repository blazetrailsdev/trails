import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("TransitionWithFailureCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let count: any;
  let run: any;
  let args: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should only run those that match transition context", async () => {
    count = 0;
    const callback: any = () => (count += 1);
    machine.afterFailure({ do: callback });
    machine.afterFailure({ on: "park", do: callback });
    machine.afterFailure({ on: "ignite", do: callback });
    await transition.runCallbacks(() => ({ success: false }));
    expect(count).toEqual(2);
  });

  it("should run if not successful", async () => {
    machine.afterFailure((_object: any) => (run = true));
    await transition.runCallbacks(() => ({ success: false }));
    expect(run).toBeTruthy();
  });

  it("should not run if successful", async () => {
    run = false;
    machine.afterFailure((_object: any) => (run = true));
    await transition.runCallbacks(() => ({ success: true }));
    expect(run).toBeFalsy();
  });

  it("should pass transition as argument", async () => {
    machine.afterFailure((...localArgs: any[]) => (args = localArgs));
    await transition.runCallbacks(() => ({ success: false }));
    expect(args).toEqualRuby([object, transition]);
  });

  it("should catch halts", async () => {
    machine.afterFailure(() => {
      kernelThrow(":halt");
    });
    const result: any = await transition.runCallbacks(() => ({ success: false }));
    expect(result).toBeTruthy();
  });

  it("should not catch exceptions", async () => {
    machine.afterFailure(() => raise(new ArgumentError()));
    await expect(
      (async () => {
        await transition.runCallbacks(() => ({ success: false }));
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("should not be able to run twice", async () => {
    count = 0;
    machine.afterFailure(() => (count += 1));
    await transition.runCallbacks(() => ({ success: false }));
    await transition.runCallbacks(() => ({ success: false }));
    expect(count).toEqual(1);
  });

  it("should not be able to run twice if halted", async () => {
    count = 0;
    machine.afterFailure(() => {
      count += 1;
      kernelThrow(":halt");
    });
    await transition.runCallbacks(() => ({ success: false }));
    await transition.runCallbacks(() => ({ success: false }));
    expect(count).toEqual(1);
  });

  it("should be able to run again after resetting", async () => {
    count = 0;
    machine.afterFailure(() => (count += 1));
    await transition.runCallbacks(() => ({ success: false }));
    await transition.reset();
    await transition.runCallbacks(() => ({ success: false }));
    expect(count).toEqual(2);
  });
});
