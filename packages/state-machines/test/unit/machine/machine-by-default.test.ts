import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { ClassMethods, InstanceMethods } from "@blazetrails/state-machines/extensions";

describe("MachineByDefaultTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("should have an owner class", () => {
    expect(machine.ownerClass).toEqualRuby(klass);
  });

  it("should have a name", () => {
    expect(machine.name).toEqual("state");
  });

  it("should have an attribute", () => {
    expect(machine.attribute()).toEqual("state");
  });

  it("should prefix custom attributes with attribute", () => {
    expect(machine.attribute("event")).toEqual("stateEvent");
  });

  it("should have an initial state", () => {
    expect(machine.initialState(object)).not.toBeNull();
  });

  it("should have a nil initial state", () => {
    expect(machine.initialState(object).value()).toBeNull();
  });

  it("should not have any events", () => {
    expect(machine.events.length > 0).toBeFalsy();
  });

  it("should not have any before callbacks", () => {
    expect(machine.callbacks.before).toHaveLength(0);
  });

  it("should not have any after callbacks", () => {
    expect(machine.callbacks.after).toHaveLength(0);
  });

  it("should not have any failure callbacks", () => {
    expect(machine.callbacks.failure).toHaveLength(0);
  });

  it("should not have an action", () => {
    expect(machine.action).toBeNull();
  });

  it("should use tranactions", () => {
    expect(machine.useTransactions).toBeTruthy();
  });

  it("should not have a namespace", () => {
    expect(machine.namespace).toBeNull();
  });

  it("should have a nil state", () => {
    expect(machine.states.keys()).toEqual([null]);
  });

  it("should set initial on nil state", () => {
    expect(machine.state(null).initial).toBeTruthy();
  });

  it("should generate default messages", () => {
    expect(machine.generateMessage("invalid")).toEqual("is invalid");
    expect(machine.generateMessage("invalidEvent", [["state", "parked"]])).toEqual(
      "cannot transition when parked",
    );
    expect(machine.generateMessage("invalidTransition", [["event", "park"]])).toEqual(
      'cannot transition via "park"',
    );
  });

  it("should define a reader attribute for the attribute", () => {
    expect(object).toRespondTo("state");
  });

  it("should define a writer attribute for the attribute", () => {
    expect(object).toRespondTo("state=");
  });

  it("should define a predicate for the attribute", () => {
    expect(object).toRespondTo("isState");
  });

  it("should define a name reader for the attribute", () => {
    expect(object).toRespondTo("stateName");
  });

  it("should define an event reader for the attribute", () => {
    expect(object).toRespondTo("stateEvents");
  });

  it("should define a transition reader for the attribute", () => {
    expect(object).toRespondTo("stateTransitions");
  });

  it("should define a path reader for the attribute", () => {
    expect(object).toRespondTo("statePaths");
  });

  it("should define an event runner for the attribute", () => {
    expect(object).toRespondTo("fireStateEvent");
  });

  it("should not define an event attribute reader", () => {
    expect(object).not.toRespondTo("stateEvent");
  });

  it("should not define an event attribute writer", () => {
    expect(object).not.toRespondTo("stateEvent=");
  });

  it("should not define an event transition attribute reader", () => {
    expect(object).not.toRespondTo("stateEventTransition");
  });

  it("should not define an event transition attribute writer", () => {
    expect(object).not.toRespondTo("stateEventTransition=");
  });

  it("should define a human attribute name reader for the attribute", () => {
    expect(klass).toRespondTo("humanStateName");
  });

  it("should define a human event name reader for the attribute", () => {
    expect(klass).toRespondTo("humanStateEventName");
  });

  it("should not define singular with scope", () => {
    expect(klass).not.toRespondTo("withState");
  });

  it("should not define singular without scope", () => {
    expect(klass).not.toRespondTo("withoutState");
  });

  it("should not define plural with scope", () => {
    expect(klass).not.toRespondTo("withStates");
  });

  it("should not define plural without scope", () => {
    expect(klass).not.toRespondTo("withoutStates");
  });

  it("should extend owner class with class methods", () => {
    expect(rbObjIsKindOf(klass, ClassMethods)).toBeTruthy();
  });

  it("should include instance methods in owner class", () => {
    expect(rbModAncestors(klass)).toContain(InstanceMethods);
  });

  it("should define state machines reader", () => {
    const expected: any = { state: machine };
    expect(klass.stateMachines).toEqualRuby(expected);
  });
});
