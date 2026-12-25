import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithoutCachedLambdaValueTest", () => {
  let klass: any;
  let machine: any;
  let dynamicValue: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    dynamicValue = () => ["value"];
    machine.states.append((state = new State(machine, "parked", { value: dynamicValue })));
  });

  it("should not be caching", () => {
    expect(state.cache).toBeFalsy();
  });

  it("should evaluate value each time", () => {
    const value1: any = state.value();
    const value2: any = state.value();
    expect(value2).not.toBe(value1);
  });

  it("should not update value index for state collection", () => {
    state.value();
    expect(machine.states.get(["value"], "value")).toBeNull();
    expect(machine.states.get(dynamicValue, "value")).toEqualRuby(state);
  });
});
