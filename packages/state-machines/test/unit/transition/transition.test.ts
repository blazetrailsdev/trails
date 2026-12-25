import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Transition } from "@blazetrails/state-machines/transition";

describe("TransitionTest", () => {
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

  it("should have an object", () => {
    expect(transition.object).toEqualRuby(object);
  });

  it("should have a machine", () => {
    expect(transition.machine).toEqualRuby(machine);
  });

  it("should have an event", () => {
    expect(transition.event).toEqual("ignite");
  });

  it("should have a qualified event", () => {
    expect(transition.qualifiedEvent).toEqual("ignite");
  });

  it("should have a human event", () => {
    expect(transition.humanEvent).toEqual("ignite");
  });

  it("should have a from value", () => {
    expect(transition.from).toEqual("parked");
  });

  it("should have a from name", () => {
    expect(transition.fromName).toEqual("parked");
  });

  it("should have a qualified from name", () => {
    expect(transition.qualifiedFromName).toEqual("parked");
  });

  it("should have a human from name", () => {
    expect(transition.humanFromName).toEqual("parked");
  });

  it("should have a to value", () => {
    expect(transition.to).toEqual("idling");
  });

  it("should have a to name", () => {
    expect(transition.toName).toEqual("idling");
  });

  it("should have a qualified to name", () => {
    expect(transition.qualifiedToName).toEqual("idling");
  });

  it("should have a human to name", () => {
    expect(transition.humanToName).toEqual("idling");
  });

  it("should have an attribute", () => {
    expect(transition.attribute).toEqual("state");
  });

  it("should not have an action", () => {
    expect(transition.action).toBeNull();
  });

  it("should not be transient", () => {
    expect(transition.isTransient()).toBeFalsy();
  });

  it("should generate attributes", () => {
    const expected: any = {
      object: object,
      attribute: "state",
      event: "ignite",
      from: "parked",
      to: "idling",
    };
    expect(transition.attributes).toEqualRuby(expected);
  });

  it("should have empty args", () => {
    expect(transition.args).toHaveLength(0);
  });

  it("should not have a result", () => {
    expect(transition.result).toBeNull();
  });

  it("should use pretty inspect", () => {
    expect(transition.inspect()).toEqual(
      '#<StateMachines::Transition attribute=:state event=:ignite from="parked" from_name=:parked to="idling" to_name=:idling>',
    );
  });
});
