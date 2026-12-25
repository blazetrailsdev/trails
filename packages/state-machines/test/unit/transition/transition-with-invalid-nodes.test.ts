import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithInvalidNodesTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
  });

  it("should raise exception without event", () => {
    expect(() => {
      // @ts-expect-error invalid on purpose
      new Transition(object, machine, null, "parked", "idling");
    }).toThrow(IndexError);
  });

  it("should raise exception with invalid event", () => {
    expect(() => {
      new Transition(object, machine, "invalid", "parked", "idling");
    }).toThrow(IndexError);
  });

  it("should raise exception with invalid from state", () => {
    expect(() => {
      new Transition(object, machine, "ignite", "invalid", "idling");
    }).toThrow(IndexError);
  });

  it("should raise exception with invalid to state", () => {
    expect(() => {
      new Transition(object, machine, "ignite", "parked", "invalid");
    }).toThrow(IndexError);
  });
});
