import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { InvalidTransition } from "@blazetrails/state-machines/error";

describe("InvalidTransitionWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;
  let invalidTransition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "alarm" });
    state = machine.state("active");
    machine.event("disable");
    object = new klass();
    object.state = "active";
    invalidTransition = new InvalidTransition(object, machine, "disable");
  });

  it("should have an event", () => {
    expect(invalidTransition.event).toEqual("disable");
  });

  it("should have a qualified event", () => {
    expect(invalidTransition.qualifiedEvent).toEqual("disable_alarm");
  });

  it("should have a from name", () => {
    expect(invalidTransition.fromName).toEqual("active");
  });

  it("should have a qualified from name", () => {
    expect(invalidTransition.qualifiedFromName).toEqual("alarm_active");
  });
});
