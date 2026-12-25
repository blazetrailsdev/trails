import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { classModule, constSet, include } from "@blazetrails/ruby-compat/include";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";

describe("MachineWithCustomPluralTest", () => {
  let integration: any;

  beforeEach(() => {
    integration = class {
      static readonly [classModule] = true;
      static withScopes: any = [];
      static withoutScopes: any = [];
      createWithScope(name: any) {
        integration.withScopes.push(name);
        return () => {};
      }
      createWithoutScope(name: any) {
        integration.withoutScopes.push(name);
        return () => {};
      }
    };
    include(integration, Base);
    constSet(TopLevel, "Custom", integration);
    Integrations.register(integration);
  });

  afterEach(() => {
    Integrations.reset();
    rbModRemoveConst(TopLevel, "Custom");
  });

  it("should define a singular and plural with scope", () => {
    new Machine(newClass(), { integration: "custom", plural: "staties" });
    expect(integration.withScopes).toEqual(["withState", "withStaties"]);
  });

  it("should define a singular and plural without scope", () => {
    new Machine(newClass(), { integration: "custom", plural: "staties" });
    expect(integration.withoutScopes).toEqual(["withoutState", "withoutStaties"]);
  });

  it("should define single with scope if singular same as plural", () => {
    new Machine(newClass(), { integration: "custom", plural: "state" });
    expect(integration.withScopes).toEqual(["withState"]);
  });

  it("should define single without scope if singular same as plural", () => {
    new Machine(newClass(), { integration: "custom", plural: "state" });
    expect(integration.withoutScopes).toEqual(["withoutState"]);
  });
});
