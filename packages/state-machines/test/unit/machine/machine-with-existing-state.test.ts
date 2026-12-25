import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithExistingStateTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let sameState: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    state = machine.state("parked");
    sameState = machine.state("parked", { value: 1 });
  });

  it("should not create a new state", () => {
    expect(sameState).toBe(state);
  });

  it("should update attributes", () => {
    expect(state.value()).toEqual(1);
  });

  it("should no longer be able to look up state by original value", () => {
    expect(machine.states.get("parked", "value")).toBeNull();
  });

  it("should be able to look up state by new value", () => {
    expect(machine.states.get(1, "value")).toEqualRuby(state);
  });
});
