import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextProxyWithIfAndUnlessConditionsTest", () => {
  let klass: any;
  let stateContext: any;
  let object: any;
  let ifConditionResult: any;
  let unlessConditionResult: any;
  let options: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    const machine: any = new Machine(klass, { initial: "parked" });
    const state: any = machine.state("parked");
    stateContext = new StateContext(state);
    object = new klass();
    ifConditionResult = null;
    unlessConditionResult = null;
    options = stateContext.validate({
      if: () => ifConditionResult,
      unless: () => unlessConditionResult,
    })[0];
  });

  it("should be false if if condition is false", () => {
    ifConditionResult = false;
    unlessConditionResult = false;
    expect(options.if(object)).toBeFalsy();
    ifConditionResult = false;
    unlessConditionResult = true;
    expect(options.if(object)).toBeFalsy();
  });

  it("should be false if unless condition is true", () => {
    ifConditionResult = false;
    unlessConditionResult = true;
    expect(options.if(object)).toBeFalsy();
    ifConditionResult = true;
    unlessConditionResult = true;
    expect(options.if(object)).toBeFalsy();
  });

  it("should be true if if condition is true and unless condition is false", () => {
    ifConditionResult = true;
    unlessConditionResult = false;
    expect(options.if(object)).toBeTruthy();
  });
});
