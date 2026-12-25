import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";

describe("TransitionWithMultipleAfterCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;
  let callbacks: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should run in the order they were defined", async () => {
    callbacks = [];
    machine.afterTransition(() => callbacks.push(1));
    machine.afterTransition(() => callbacks.push(2));
    await transition.runCallbacks();
    expect(callbacks).toEqual([1, 2]);
  });

  it("should not run further callbacks if halted", async () => {
    callbacks = [];
    machine.afterTransition(() => {
      callbacks.push(1);
      kernelThrow(":halt");
    });
    machine.afterTransition(() => callbacks.push(2));
    expect(await transition.runCallbacks()).toBeTruthy();
    expect(callbacks).toEqual([1]);
  });

  it("should fail if any callback halted", async () => {
    machine.afterTransition(() => true);
    machine.afterTransition(() => {
      kernelThrow(":halt");
    });
    expect(await transition.runCallbacks()).toBeTruthy();
  });
});
