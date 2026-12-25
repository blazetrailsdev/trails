import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";

describe("AttributeTransitionCollectionWithAroundCallbackBeforeYieldHaltTest", () => {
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
    machine.aroundTransition(() => {
      kernelThrow(":halt");
    });
    object = new klass();
    object.stateEvent = "ignite";
    transitions = new AttributeTransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
    result = await transitions.perform();
  });

  it("should not succeed", () => {
    expect(result).toBeFalsy();
  });

  it("should not clear event", () => {
    expect(object.stateEvent).toEqual("ignite");
  });

  it("should not write event transition", () => {
    expect(object.stateEventTransition).toBeNull();
  });
});
