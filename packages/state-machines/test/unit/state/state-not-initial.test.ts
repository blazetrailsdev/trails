import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";

describe("StateNotInitialTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked", { initial: false })));
  });

  it("should not be initial", () => {
    expect(state.initial).toBeFalsy();
    expect(state.isInitial()).toBeFalsy();
  });
});
