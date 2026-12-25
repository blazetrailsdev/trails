import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithMatcherTest", () => {
  let klass: any;
  let args: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    args = null;
    machine = new Machine(klass);
    machine.states.append(
      (state = new State(machine, "parked", { if: (value: any) => value === 1 })),
    );
  });

  it("should not match actual value", () => {
    expect(state.matches("parked")).toBeFalsy();
  });

  it("should match evaluated block", () => {
    expect(state.matches(1)).toBeTruthy();
  });
});
