import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";

describe("TransitionWithAfterCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let run: any;
  let count: any;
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

  it("should run after callbacks", async () => {
    machine.afterTransition((_object: any) => (run = true));
    const result: any = await transition.runCallbacks();
    expect(result).toBeTruthy();
    expect(run).toBeTruthy();
  });

  it("should only run those that match transition context", async () => {
    count = 0;
    const callback: any = () => (count += 1);
    machine.afterTransition({ from: "parked", to: "idling", on: "park", do: callback });
    machine.afterTransition({ from: "parked", to: "parked", on: "park", do: callback });
    machine.afterTransition({ from: "parked", to: "idling", on: "ignite", do: callback });
    machine.afterTransition({ from: "idling", to: "idling", on: "park", do: callback });
    await transition.runCallbacks();
    expect(count).toEqual(1);
  });

  it("should not run if not successful", async () => {
    run = false;
    machine.afterTransition((_object: any) => (run = true));
    await transition.runCallbacks(() => ({ success: false }));
    expect(run).toBeFalsy();
  });

  it("should run if successful", async () => {
    machine.afterTransition((_object: any) => (run = true));
    await transition.runCallbacks(() => ({ success: true }));
    expect(run).toBeTruthy();
  });

  it("should pass transition as argument", async () => {
    machine.afterTransition((...localArgs: any[]) => (args = localArgs));
    await transition.runCallbacks();
    expect(args).toEqualRuby([object, transition]);
  });

  it("should catch halts", async () => {
    machine.afterTransition(() => {
      kernelThrow(":halt");
    });
    const result: any = await transition.runCallbacks();
    expect(result).toBeTruthy();
  });

  it("should not catch exceptions", async () => {
    machine.afterTransition(() => raise(new ArgumentError()));
    await expect(
      (async () => {
        await transition.runCallbacks();
      })(),
    ).rejects.toThrow(ArgumentError);
  });

  it("should not be able to run twice", async () => {
    count = 0;
    machine.afterTransition(() => (count += 1));
    await transition.runCallbacks();
    await transition.runCallbacks();
    expect(count).toEqual(1);
  });

  it("should not be able to run twice if halted", async () => {
    count = 0;
    machine.afterTransition(() => {
      count += 1;
      kernelThrow(":halt");
    });
    await transition.runCallbacks();
    await transition.runCallbacks();
    expect(count).toEqual(1);
  });

  it("should be able to run again after resetting", async () => {
    count = 0;
    machine.afterTransition(() => (count += 1));
    await transition.runCallbacks();
    await transition.reset();
    await transition.runCallbacks();
    expect(count).toEqual(2);
  });
});
