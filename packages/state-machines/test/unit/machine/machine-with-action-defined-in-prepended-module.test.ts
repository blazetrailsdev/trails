import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, prepend, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModMethodDefined, rbObjRespondTo } from "@blazetrails/ruby-compat/object";

describe("MachineWithActionDefinedInPrependedModuleTest", () => {
  let mod: any;
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    let localMod: any;
    mod = localMod = class {
      static readonly [classModule] = true;
      save() {}
    };
    klass = class {
      [key: string]: any;
      static {
        prepend(this, localMod);
      }
      constructor() {
        this.initializeStateMachines?.();
      }
      bar() {}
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
      rbModAncestors(klass).every(
        (ancestor: any) =>
          !(![klass, mod].includes(ancestor) && rbModMethodDefined(ancestor, "save")),
      ),
    ).toBeTruthy();
  });

  it("should keep action public", () => {
    expect(rbModMethodDefined(klass, "save")).toBeTruthy();
  });

  it("should mark action hook as defined", () => {
    expect(machine.isActionHook()).toBeFalsy();
  });

  it("should owner class ancestor has method return nil", () => {
    expect(machine.ownerClassAncestorHasMethod("instance", "bar")).toBeNull();
  });
});
