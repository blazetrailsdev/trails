import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithoutReadingStateTest", () => {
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
    object.state = "idling";
    transition = new Transition(object, machine, "ignite", "parked", "idling", false);
  });

  it("should not read from value from object", () => {
    expect(transition.from).toEqual("parked");
  });

  it("should have to value", () => {
    expect(transition.to).toEqual("idling");
  });
});
