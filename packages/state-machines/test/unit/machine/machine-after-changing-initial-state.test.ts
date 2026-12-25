import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineAfterChangingInitialStateTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    machine.setInitialState("idling");
    object = new klass();
  });

  it("should change the initial state", () => {
    expect(machine.initialState(object).name).toEqual("idling");
  });

  it("should include in known states", () => {
    expect(machine.states.map((it: any) => it.name)).toEqual(["parked", "idling"]);
  });

  it("should reset original initial state", () => {
    expect(machine.state("parked").initial).toBeFalsy();
  });

  it("should set new state to initial", () => {
    expect(machine.state("idling").initial).toBeTruthy();
  });
});
