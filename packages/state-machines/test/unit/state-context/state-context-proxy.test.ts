import { beforeEach, describe, expect, it } from "vitest";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextProxyTest", () => {
  let klass: any;
  let stateContext: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    const machine: any = new Machine(klass, { initial: "parked" });
    const state: any = machine.state("parked");
    stateContext = new StateContext(state);
  });

  it("should call class with same arguments", () => {
    const options: any = {};
    const validation: any = stateContext.validate("name", options);
    expect(validation).toEqualRuby(["name", options]);
  });

  it("should pass block through to class", () => {
    const options: any = {};
    const proxyBlock: any = rbBlock(() => {});
    const validation: any = stateContext.validate("name", options, proxyBlock);
    expect(validation).toEqualRuby(["name", options, proxyBlock]);
  });
});
