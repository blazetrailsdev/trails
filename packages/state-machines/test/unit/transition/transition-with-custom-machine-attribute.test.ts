import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithCustomMachineAttributeTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, "state", { attribute: "state_id" });
    machine.state("off", { value: 1 });
    machine.state("active", { value: 2 });
    machine.event("activate");
    object = new klass();
    object.state_id = 1;
    transition = new Transition(object, machine, "activate", "off", "active");
  });

  it("should persist", () => {
    transition.persist();
    expect(object.state_id).toEqual(2);
  });

  it("should rollback", () => {
    object.state_id = 2;
    transition.rollback();
    expect(object.state_id).toEqual(1);
  });
});
