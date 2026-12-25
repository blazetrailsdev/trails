import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithCustomNameTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, "status");
    object = new klass();
  });

  it("should use custom name", () => {
    expect(machine.name).toEqual("status");
  });

  it("should use custom name for attribute", () => {
    expect(machine.attribute()).toEqual("status");
  });

  it("should prefix custom attributes with custom name", () => {
    expect(machine.attribute("event")).toEqual("statusEvent");
  });

  it("should define a reader attribute for the attribute", () => {
    expect(object).toRespondTo("status");
  });

  it("should define a writer attribute for the attribute", () => {
    expect(object).toRespondTo("status=");
  });

  it("should define a predicate for the attribute", () => {
    expect(object).toRespondTo("isStatus");
  });

  it("should define a name reader for the attribute", () => {
    expect(object).toRespondTo("statusName");
  });

  it("should define an event reader for the attribute", () => {
    expect(object).toRespondTo("statusEvents");
  });

  it("should define a transition reader for the attribute", () => {
    expect(object).toRespondTo("statusTransitions");
  });

  it("should define an event runner for the attribute", () => {
    expect(object).toRespondTo("fireStatusEvent");
  });

  it("should define a human attribute name reader for the attribute", () => {
    expect(klass).toRespondTo("humanStatusName");
  });

  it("should define a human event name reader for the attribute", () => {
    expect(klass).toRespondTo("humanStatusEventName");
  });
});
