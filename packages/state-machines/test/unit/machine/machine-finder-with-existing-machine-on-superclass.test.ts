import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjRespondTo, rbObjSingletonClass } from "@blazetrails/ruby-compat/object";

describe("MachineFinderWithExistingMachineOnSuperclassTest", () => {
  class Custom {
    static readonly [classModule] = true;
    static matches(_klass: any) {
      return false;
    }
  }
  include(Custom, Base);
  let baseClass: any;
  let baseMachine: any;
  let klass: any;
  let machine: any;

  beforeEach(() => {
    Integrations.register(Custom);
    baseClass = newClass();
    baseMachine = new Machine(baseClass, "status", { action: "save", integration: "custom" });
    baseMachine.event("ignite", () => {});
    baseMachine.beforeTransition(() => {});
    baseMachine.afterTransition(() => {});
    baseMachine.aroundTransition(() => {});
    klass = newClass(baseClass);
    machine = Machine.findOrCreate(klass, "status", () => {});
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should accept a block", () => {
    let called: any = false;
    Machine.findOrCreate(
      newClass(baseClass),
      (machine: any) => (called = rbObjRespondTo(machine, "event")),
    );
    expect(called).toBeTruthy();
  });

  it("should not create a new machine if no block or options", () => {
    const machine: any = Machine.findOrCreate(newClass(baseClass), "status");
    expect(baseMachine).toBe(machine);
  });

  it("should create a new machine if given options", () => {
    const machine: any = Machine.findOrCreate(klass, "status", { initial: "parked" });
    expect(machine).not.toBeNull();
    expect(baseMachine).not.toBe(machine);
  });

  it("should create a new machine if given block", () => {
    expect(machine).not.toBeNull();
    expect(baseMachine).not.toBe(machine);
  });

  it("should copy the base attribute", () => {
    expect(machine.attribute()).toEqual("status");
  });

  it("should copy the base configuration", () => {
    expect(machine.action).toEqual("save");
  });

  it("should copy events", () => {
    expect(machine.events.length).toEqual(1);
  });

  it("should copy before callbacks", () => {
    expect(machine.callbacks.before).toEqualRuby(baseMachine.callbacks.before);
  });

  it("should copy after transitions", () => {
    expect(machine.callbacks.after).toEqualRuby(baseMachine.callbacks.after);
  });

  it("should use the same integration", () => {
    const classAncestors: any = rbModAncestors(rbObjSingletonClass(machine));
    expect(classAncestors).toContain(Custom);
  });
});
