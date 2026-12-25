import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextProxyWithoutConditionsTest", () => {
  let klass: any;
  let stateContext: any;
  let object: any;
  let options: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    const machine: any = new Machine(klass, { initial: "parked" });
    const state: any = machine.state("parked");
    stateContext = new StateContext(state);
    object = new klass();
    options = stateContext.validate()[0];
  });

  it("should have options configuration", () => {
    expect(options).toBeInstanceOf(Object);
  });

  it("should have if option", () => {
    expect(options.if).not.toBeNull();
  });

  it("should be false if state is different", () => {
    object.state = null;
    expect(options.if(object)).toBeFalsy();
  });

  it("should be true if state matches", () => {
    expect(options.if(object)).toBeTruthy();
  });
});
