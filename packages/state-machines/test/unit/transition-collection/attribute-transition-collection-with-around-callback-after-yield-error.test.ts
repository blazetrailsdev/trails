import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { raise } from "../../support/assertions.js";
import { AttributeTransitionCollection } from "@blazetrails/state-machines/transition-collection";
import { Transition } from "@blazetrails/state-machines/transition";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

describe("AttributeTransitionCollectionWithAroundCallbackAfterYieldErrorTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transitions: any;

  beforeEach(async () => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked", action: "save" });
    machine.state("idling");
    machine.event("ignite");
    machine.aroundTransition(async (block: any) => {
      await block();
      return raise(new ArgumentError());
    });
    object = new klass();
    object.stateEvent = "ignite";
    transitions = new AttributeTransitionCollection([
      new Transition(object, machine, "ignite", "parked", "idling"),
    ]);
    try {
      await transitions.perform();
    } catch (error) {
      if (!(error instanceof StandardError)) throw error;
    }
  });

  it("should clear event", () => {
    expect(object.stateEvent).toBeNull();
  });

  it("should not write event transition", () => {
    expect(object.stateEventTransition).toBeNull();
  });
});
