import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionEqualityTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "ignite", "parked", "idling");
  });

  it("should be equal with same properties", () => {
    const localTransition: any = new Transition(object, machine, "ignite", "parked", "idling");
    expect(transition).toEqualRuby(localTransition);
  });

  it("should not be equal with different machines", () => {
    const machine: any = new Machine(klass, "status", { namespace: "other" });
    machine.state("parked", "idling");
    machine.event("ignite");
    const localTransition: any = new Transition(object, machine, "ignite", "parked", "idling");
    expect(transition).not.toEqualRuby(localTransition);
  });

  it("should not be equal with different objects", () => {
    const localTransition: any = new Transition(new klass(), machine, "ignite", "parked", "idling");
    expect(transition).not.toEqualRuby(localTransition);
  });

  it("should not be equal with different event names", () => {
    machine.event("park");
    const localTransition: any = new Transition(object, machine, "park", "parked", "idling");
    expect(transition).not.toEqualRuby(localTransition);
  });

  it("should not be equal with different from state names", () => {
    machine.state("first_gear");
    const localTransition: any = new Transition(object, machine, "ignite", "first_gear", "idling");
    expect(transition).not.toEqualRuby(localTransition);
  });

  it("should not be equal with different to state names", () => {
    machine.state("first_gear");
    const localTransition: any = new Transition(object, machine, "ignite", "idling", "first_gear");
    expect(transition).not.toEqualRuby(localTransition);
  });
});
