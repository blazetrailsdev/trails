import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithNilActionTest", () => {
  class Custom {
    static readonly [classModule] = true;
    static _defaults: any = { action: "save" };
  }
  include(Custom, Base);

  beforeEach(() => {
    Integrations.register(Custom);
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should have a nil action", () => {
    const machine: any = new Machine(newClass(), { action: null, integration: "custom" });
    expect(machine.action).toBeNull();
  });

  it("should have default action", () => {
    const machine: any = new Machine(newClass(), { integration: "custom" });
    expect(machine.action).toEqual("save");
  });
});
