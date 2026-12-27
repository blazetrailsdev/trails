import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithIntegrationTest", () => {
  class Custom {
    static readonly [classModule] = true;
    initialized: any = null;
    withScopes: any = null;
    withoutScopes: any = null;
    ranTransaction: any = null;
    static _defaults: any = { action: "save", useTransactions: false };
    afterInitialize() {
      return (this.initialized = true);
    }
    createWithScope(name: any) {
      (this.withScopes ??= []).push(name);
      return () => {};
    }
    createWithoutScope(name: any) {
      (this.withoutScopes ??= []).push(name);
      return () => {};
    }
    async transaction(_: any, block?: any) {
      this.ranTransaction = true;
      return await block();
    }
  }
  include(Custom, Base);
  let machine: any;

  beforeEach(() => {
    Integrations.register(Custom);
    machine = new Machine(newClass(), { integration: "custom" });
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should call after initialize hook", () => {
    expect(machine.initialized).toBeTruthy();
  });

  it("should use the default action", () => {
    expect(machine.action).toEqual("save");
  });

  it("should use the custom action if specified", () => {
    const machine: any = new Machine(newClass(), { integration: "custom", action: "saveBang" });
    expect(machine.action).toEqual("saveBang");
  });

  it("should use the default use transactions", () => {
    expect(machine.useTransactions).toBeFalsy();
  });

  it("should use the custom use transactions if specified", () => {
    const machine: any = new Machine(newClass(), { integration: "custom", useTransactions: true });
    expect(machine.useTransactions).toBeTruthy();
  });

  it("should define a singular and plural with scope", () => {
    expect(machine.withScopes).toEqual(["withState", "withStates"]);
  });

  it("should define a singular and plural without scope", () => {
    expect(machine.withoutScopes).toEqual(["withoutState", "withoutStates"]);
  });
});
