import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithSkippedAfterCallbacksTest", () => {
  let klass: any;
  let callbacks: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let transition: any;
  let result: any;

  beforeEach(async () => {
    klass = newClass();
    callbacks = [];
    machine = new Machine(klass, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.afterTransition(() => callbacks.push("after"));
    object = new klass();
    transitions = new TransitionCollection(
      [(transition = new Transition(object, machine, "ignite", "parked", "idling"))],
      { after: false },
    );
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should not run after callbacks", () => {
    expect(callbacks).not.toContainEqual("after");
  });

  it("should run after callbacks on subsequent perform", async () => {
    await new TransitionCollection([transition]).perform();
    expect(callbacks).toContainEqual("after");
  });
});
