import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModMethodDefined, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";

describe("MachineWithActionDefinedInSuperclassTest", () => {
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    superclass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {}
    };
    klass = newClass(superclass);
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

  it("should define action", () => {
    expect(
      rbModAncestors(klass).some(
        (ancestor: any) =>
          ![klass, superclass].includes(ancestor) && rbModMethodDefined(ancestor, "save"),
      ),
    ).toBeTruthy();
  });

  it("should keep action public", () => {
    expect(rbModMethodDefined(klass, "save")).toBeTruthy();
  });

  it("should mark action hook as defined", () => {
    expect(machine.isActionHook()).toBeTruthy();
  });
});
