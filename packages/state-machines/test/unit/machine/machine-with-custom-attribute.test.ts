import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

class MachineWithCustomAttributeIntegration {
  static readonly [classModule] = true;
  static integrationName() {
    return "custom-attribute";
  }
  static _defaults: any = { action: "save", useTransactions: false };
  createWithScope(_name: any) {
    return () => {};
  }
  createWithoutScope(_name: any) {
    return () => {};
  }
}
include(MachineWithCustomAttributeIntegration, Base);

describe("MachineWithCustomAttributeTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    Integrations.register(MachineWithCustomAttributeIntegration);
    klass = newClass();
    machine = new Machine(
      klass,
      "state",
      { attribute: "state_id", initial: "active", integration: "custom-attribute" },
      (machine: any) =>
        machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
    );
    object = new klass();
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should define a reader attribute for the attribute", () => {
    expect(object).toRespondTo("state_id");
  });

  it("should define a writer attribute for the attribute", () => {
    expect(object).toRespondTo("state_id=");
  });

  it("should define a predicate for the attribute", () => {
    expect(object).toRespondTo("isState");
  });

  it("should define a name reader for the attribute", () => {
    expect(object).toRespondTo("stateName");
  });

  it("should define a human name reader for the attribute", () => {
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

  it("should define a human attribute name reader", () => {
    expect(klass).toRespondTo("humanStateName");
  });

  it("should define a human event name reader", () => {
    expect(klass).toRespondTo("humanStateEventName");
  });

  it("should define singular with scope", () => {
    expect(klass).toRespondTo("withState");
  });

  it("should define singular without scope", () => {
    expect(klass).toRespondTo("withoutState");
  });

  it("should define plural with scope", () => {
    expect(klass).toRespondTo("withStates");
  });

  it("should define plural without scope", () => {
    expect(klass).toRespondTo("withoutStates");
  });

  it("should define state machines reader", () => {
    const expected: any = { state: machine };
    expect(klass.stateMachines).toEqualRuby(expected);
  });
});
