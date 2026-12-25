import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";

describe("MachineWithActionAlreadyOverriddenTest", () => {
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
    new Machine(klass, { action: "save" });
    machine = new Machine(klass, "status", { action: "save" });
    object = new klass();
  });

  it("should not redefine action", () => {
    expect(
      rbModAncestors(klass).filter(
        (ancestor: any) =>
          ![klass, superclass].includes(ancestor) && rbModMethodDefined(ancestor, "save"),
      ).length,
    ).toEqual(1);
  });

  it("should mark action hook as defined", () => {
    expect(machine.isActionHook()).toBeTruthy();
  });
});
