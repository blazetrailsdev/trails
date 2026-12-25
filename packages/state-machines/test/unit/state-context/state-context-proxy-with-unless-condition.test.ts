import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";

describe("StateContextProxyWithUnlessConditionTest", () => {
  let klass: any;
  let stateContext: any;
  let object: any;
  let conditionResult: any;
  let options: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    const machine: any = new Machine(klass, { initial: "parked" });
    const state: any = machine.state("parked");
    stateContext = new StateContext(state);
    object = new klass();
    conditionResult = null;
    options = stateContext.validate({ unless: () => conditionResult })[0];
  });

  it("should have if option", () => {
    expect(options.if).not.toBeNull();
  });

  it("should be false if state is different", () => {
    object.state = null;
    expect(options.if(object)).toBeFalsy();
  });

  it("should be false if original condition is true", () => {
    conditionResult = true;
    expect(options.if(object)).toBeFalsy();
  });

  it("should be true if state matches and original condition is false", () => {
    conditionResult = false;
    expect(options.if(object)).toBeTruthy();
  });

  it("should evaluate symbol condition", () => {
    rbModAttrReader(klass, "callback");
    rbModAttrWriter(klass, "callback");
    const options: any = stateContext.validate({ unless: "callback" })[0];
    const object: any = new klass();
    object.callback = true;
    expect(options.if(object)).toBeFalsy();
    object.callback = false;
    expect(options.if(object)).toBeTruthy();
  });

  // PERMANENT-SKIP: packages/state-machines/CLAUDE.md, "Ruby-source strings are not evaluated"
  it.skip("should evaluate string condition", () => {});
});
