import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("AttributeTransitionCollectionWithAroundCallbackAfterYieldHaltTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transitions: any;
  let result: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked", action: "save" });
    machine.state("idling");
    machine.event("ignite");
    machine.aroundTransition(async (block: any) => {
      await block();
      kernelThrow(":halt");
    });
    object = new klass();
    object.stateEvent = "ignite";
    transitions = new AttributeTransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
    result = await transitions.perform();
  });

  it("should succeed", () => {
    expect(result).toBeTruthy();
  });

  it("should clear event", () => {
    expect(object.stateEvent).toBeNull();
  });

  it("should not write event transition", () => {
    expect(object.stateEventTransition).toBeNull();
  });
});
