import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithNamespaceTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { namespace: "alarm" });
    machine.states.append((state = new State(machine, "active")));
    object = new klass();
  });

  it("should have a name", () => {
    expect(state.name).toEqual("active");
  });

  it("should have a qualified name", () => {
    expect(state.qualifiedName).toEqual("alarm_active");
  });

  it("should namespace predicate", () => {
    expect(object).toRespondTo("isAlarmActive");
  });
});
