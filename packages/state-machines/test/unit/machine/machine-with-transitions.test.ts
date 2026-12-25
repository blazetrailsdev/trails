import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("MachineWithTransitionsTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
  });

  it("should require on event", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.transition({ parked: "idling" });
    });
    expect(exception.message).toEqual("Must specify :on event");
  });

  it("should not allow except on option", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.transition({}, { exceptOn: "ignite", on: "ignite" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :exceptOn. Valid keys are: :if, :unless, :ifState, :unlessState, :ifAllStates, :unlessAllStates, :ifAnyState, :unlessAnyState",
    );
  });

  it("should allow transitioning without a to state", () => {
    machine.transition({ from: "parked" }, { on: "ignite" });
  });

  it("should allow transitioning without a from state", () => {
    machine.transition({ to: "idling" }, { on: "ignite" });
  });

  it("should allow except from option", () => {
    machine.transition({ exceptFrom: "idling" }, { on: "ignite" });
  });

  it("should allow except to option", () => {
    machine.transition({ exceptTo: "parked" }, { on: "ignite" });
  });

  it("should allow implicit options", () => {
    const branch: any = machine.transition({ first_gear: "second_gear" }, { on: "shift_up" });
    expect(branch).toBeInstanceOf(Branch);
    const stateRequirements: any = branch.stateRequirements;
    expect(stateRequirements.length).toEqual(1);
    expect(stateRequirements[0].from).toBeInstanceOf(WhitelistMatcher);
    expect(stateRequirements[0].from.values).toEqual(["first_gear"]);
    expect(stateRequirements[0].to).toBeInstanceOf(WhitelistMatcher);
    expect(stateRequirements[0].to.values).toEqual(["second_gear"]);
    expect(branch.eventRequirement).toBeInstanceOf(WhitelistMatcher);
    expect(branch.eventRequirement.values).toEqual(["shift_up"]);
  });

  it("should allow multiple implicit options", () => {
    const branch: any = machine.transition(
      { first_gear: "second_gear", second_gear: "third_gear" },
      { on: "shift_up" },
    );
    const stateRequirements: any = branch.stateRequirements;
    expect(stateRequirements.length).toEqual(2);
  });

  it("should allow verbose options", () => {
    const branch: any = machine.transition({ from: "parked", to: "idling" }, { on: "ignite" });
    expect(branch).toBeInstanceOf(Branch);
  });

  it("should include all transition states in machine states", () => {
    machine.transition({ parked: "idling" }, { on: "ignite" });
    expect(machine.states.map((state: any) => state.name)).toEqual(["parked", "idling"]);
  });

  it("should include all transition events in machine events", () => {
    machine.transition({ parked: "idling" }, { on: "ignite" });
    expect(machine.events.map((event: any) => event.name)).toEqual(["ignite"]);
  });

  it("should allow multiple events", () => {
    const branches: any = machine.transition({ parked: "ignite" }, { on: ["ignite", "shift_up"] });
    expect(branches.length).toEqual(2);
    expect(machine.events.map((event: any) => event.name)).toEqual(["ignite", "shift_up"]);
  });

  it("should not modify options", () => {
    const options: any = { parked: "idling", on: "ignite" };
    machine.transition(options);
    expect(options).toEqual({ parked: "idling", on: "ignite" });
  });
});
