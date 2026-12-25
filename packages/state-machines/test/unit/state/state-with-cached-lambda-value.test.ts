import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithCachedLambdaValueTest", () => {
  let klass: any;
  let machine: any;
  let dynamicValue: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    dynamicValue = () => "value";
    machine.states.append(
      (state = new State(machine, "parked", { value: dynamicValue, cache: true })),
    );
  });

  it("should be caching", () => {
    expect(state.cache).toBeTruthy();
  });

  it("should evaluate value", () => {
    expect(state.value()).toEqual("value");
  });

  it("should only evaluate value once", () => {
    const value: any = state.value();
    expect(state.value()).toBe(value);
  });

  it("should update value index for state collection", () => {
    state.value();
    expect(machine.states.get("value", "value")).toEqualRuby(state);
    expect(machine.states.get(dynamicValue, "value")).toBeNull();
  });
});
