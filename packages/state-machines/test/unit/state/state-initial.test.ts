import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";

describe("StateInitialTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked", { initial: true })));
  });

  it("should be initial", () => {
    expect(state.initial).toBeTruthy();
    expect(state.isInitial()).toBeTruthy();
  });
});
