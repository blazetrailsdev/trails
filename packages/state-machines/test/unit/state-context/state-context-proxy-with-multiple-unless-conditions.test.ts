import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextProxyWithMultipleUnlessConditionsTest", () => {
  let klass: any;
  let stateContext: any;
  let object: any;
  let firstConditionResult: any;
  let secondConditionResult: any;
  let options: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    const machine: any = new Machine(klass, { initial: "parked" });
    const state: any = machine.state("parked");
    stateContext = new StateContext(state);
    object = new klass();
    firstConditionResult = null;
    secondConditionResult = null;
    options = stateContext.validate({
      unless: [() => firstConditionResult, () => secondConditionResult],
    })[0];
  });

  it("should be true if all conditions are false", () => {
    firstConditionResult = false;
    secondConditionResult = false;
    expect(options.if(object)).toBeTruthy();
  });

  it("should be false if any condition is true", () => {
    firstConditionResult = true;
    secondConditionResult = false;
    expect(options.if(object)).toBeFalsy();
    firstConditionResult = false;
    secondConditionResult = true;
    expect(options.if(object)).toBeFalsy();
  });
});
