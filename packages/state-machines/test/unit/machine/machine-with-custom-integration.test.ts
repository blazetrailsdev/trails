import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { newClass } from "../../support/new-class.js";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithCustomIntegrationTest", () => {
  class BaseKlass {
    [key: string]: any;
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  class Custom {
    static readonly [classModule] = true;
    static matchingAncestors(): any[] {
      return [BaseKlass];
    }
  }
  include(Custom, Base);
  let klass: any;

  beforeEach(() => {
    Integrations.register(Custom);
    klass = newClass(BaseKlass);
  });

  afterEach(() => {
    Integrations.reset();
    Custom.matchingAncestors = () => [BaseKlass];
  });

  it("should be extended by the integration if explicit", () => {
    const machine: any = new Machine(klass, { integration: "custom" });
    expect(rbModAncestors(rbObjSingletonClass(machine))).toContain(Custom);
  });

  it("should not be extended by the integration if implicit but not available", () => {
    Custom.matchingAncestors = () => [];
    const machine: any = new Machine(klass);
    expect(rbModAncestors(rbObjSingletonClass(machine))).not.toContain(Custom);
  });

  it("should not be extended by the integration if implicit but not matched", () => {
    Custom.matchingAncestors = () => [];
    const machine: any = new Machine(klass);
    expect(rbModAncestors(rbObjSingletonClass(machine))).not.toContain(Custom);
  });

  it("should be extended by the integration if implicit and available and matches", () => {
    const machine: any = new Machine(klass);
    expect(rbModAncestors(rbObjSingletonClass(machine))).toContain(Custom);
  });

  it("should not be extended by the integration if nil", () => {
    const machine: any = new Machine(klass, { integration: null });
    expect(rbModAncestors(rbObjSingletonClass(machine))).not.toContain(Custom);
  });

  it("should not be extended by the integration if false", () => {
    const machine: any = new Machine(klass, { integration: false });
    expect(rbModAncestors(rbObjSingletonClass(machine))).not.toContain(Custom);
  });
});
