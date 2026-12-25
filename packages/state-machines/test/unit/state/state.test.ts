import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("StateTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked")));
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new State(machine, "parked", { invalid: true });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :initial, :value, :cache, :if, :humanName",
    );
  });

  it("should allow changing machine", () => {
    const newMachine: any = new Machine(newClass());
    state.machine = newMachine;
    expect(state.machine).toEqualRuby(newMachine);
  });

  it("should allow changing value", () => {
    state.setValue(1);
    expect(state.value()).toEqual(1);
  });

  it("should allow changing initial", () => {
    state.initial = true;
    expect(state.initial).toBeTruthy();
  });

  it("should allow changing matcher", () => {
    const matcher: any = () => {};
    state.matcher = matcher;
    expect(state.matcher).toEqualRuby(matcher);
  });

  it("should allow changing human name", () => {
    state.setHumanName("stopped");
    expect(state.humanName()).toEqual("stopped");
  });

  it("should use pretty inspect", () => {
    expect(state.inspect()).toEqual(
      '#<StateMachines::State name=:parked value="parked" initial=false>',
    );
  });
});
