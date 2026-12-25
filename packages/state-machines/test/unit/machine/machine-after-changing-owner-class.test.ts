import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjClone } from "@blazetrails/ruby-compat/include";

describe("MachineAfterChangingOwnerClassTest", () => {
  let originalClass: any;
  let machine: any;
  let newKlass: any;
  let newMachine: any;
  let object: any;

  beforeEach(() => {
    originalClass = newClass();
    machine = new Machine(originalClass);
    newKlass = newClass(originalClass);
    newMachine = rbObjClone(machine);
    newMachine.ownerClass = newKlass;
    object = new newKlass();
  });

  it("should update owner class", () => {
    expect(newMachine.ownerClass).toEqualRuby(newKlass);
  });

  it("should not change original owner class", () => {
    expect(machine.ownerClass).toEqualRuby(originalClass);
  });

  it("should change the associated machine in the new class", () => {
    expect(newKlass.stateMachines.get("state")).toEqualRuby(newMachine);
  });

  it("should not change the associated machine in the original class", () => {
    expect(originalClass.stateMachines.get("state")).toEqualRuby(machine);
  });
});
