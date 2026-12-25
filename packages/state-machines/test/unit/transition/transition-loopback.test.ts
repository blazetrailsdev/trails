import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionLoopbackTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked");
    machine.event("park");
    object = new klass();
    object.state = "parked";
    transition = new Transition(object, machine, "park", "parked", "parked");
  });

  it("should be loopback", () => {
    expect(transition.isLoopback()).toBeTruthy();
  });
});
