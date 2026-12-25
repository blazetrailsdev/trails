import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModMethodDefined, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";

describe("MachineWithActionDefinedInClassTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {}
    };
    machine = new Machine(klass, { action: "save" });
    object = new klass();
  });

  it("should define an event attribute reader", () => {
    expect(object).toRespondTo("stateEvent");
  });

  it("should define an event attribute writer", () => {
    expect(object).toRespondTo("stateEvent=");
  });

  it("should define an event transition attribute reader", () => {
    expect(rbObjRespondTo(object, "stateEventTransition")).toBeTruthy();
  });

  it("should define an event transition attribute writer", () => {
    expect(rbObjRespondTo(object, "stateEventTransition=")).toBeTruthy();
  });

  it("should not define action", () => {
    expect(
      rbModAncestors(klass).some(
        (ancestor: any) => ancestor !== klass && rbModMethodDefined(ancestor, "save"),
      ),
    ).toBeFalsy();
  });

  it("should not mark action hook as defined", () => {
    expect(machine.isActionHook()).toBeFalsy();
  });
});
