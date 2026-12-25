import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { TransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionCollectionWithSkippedAfterCallbacksAndAroundCallbacksTest", () => {
  let klass: any;
  let callbacks: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    callbacks = [];
    machine = new Machine(klass, { initial: "parked" });
    machine.state("idling");
    machine.event("ignite");
    machine.aroundTransition(async (block: any) => {
      callbacks.push("around_before");
      await block();
      return callbacks.push("around_after");
    });
    object = new klass();
    transitions = new TransitionCollection(
      [(transition = new Transition(object, machine, "ignite", "parked", "idling"))],
      { after: false },
    );
  });

  it("should succeed", async () => {
    await transitions.perform();
    expect(await transitions.perform()).toBeTruthy();
  });

  it("should not enter around callbacks", async () => {
    await transitions.perform();
    expect(callbacks).toHaveLength(0);
  });

  it("should run around callbacks after yield on subsequent perform", async () => {
    await transitions.perform();
    await new TransitionCollection([transition]).perform();
    expect(callbacks).toContainEqual("around_after");
  });

  it("should run the around callback once around the subsequent perform", async () => {
    await transitions.perform();
    await new TransitionCollection([transition]).perform();
    expect(callbacks).toEqual(["around_before", "around_after"]);
  });
});
