import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let transition: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "alarm" });
    machine.state("off", "active");
    machine.event("activate");
    object = new klass();
    object.state = "off";
    transition = new Transition(object, machine, "activate", "off", "active");
  });

  it("should have an event", () => {
    expect(transition.event).toEqual("activate");
  });

  it("should have a qualified event", () => {
    expect(transition.qualifiedEvent).toEqual("activate_alarm");
  });

  it("should have a from name", () => {
    expect(transition.fromName).toEqual("off");
  });

  it("should have a qualified from name", () => {
    expect(transition.qualifiedFromName).toEqual("alarm_off");
  });

  it("should have a human from name", () => {
    expect(transition.humanFromName).toEqual("off");
  });

  it("should have a to name", () => {
    expect(transition.toName).toEqual("active");
  });

  it("should have a qualified to name", () => {
    expect(transition.qualifiedToName).toEqual("alarm_active");
  });

  it("should have a human to name", () => {
    expect(transition.humanToName).toEqual("active");
  });
});
