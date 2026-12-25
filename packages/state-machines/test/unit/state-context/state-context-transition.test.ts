import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";
import { Branch } from "@blazetrails/state-machines/branch";
import { WhitelistMatcher } from "@blazetrails/state-machines/matcher";

describe("StateContextTransitionTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let stateContext: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    state = machine.state("parked");
    stateContext = new StateContext(state);
  });

  it("should not allow except to", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({ exceptTo: "idling" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :exceptTo. Valid keys are: :from, :to, :on, :if, :unless, :before, :around, :after",
    );
  });

  it("should not allow except from", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({ exceptFrom: "idling" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :exceptFrom. Valid keys are: :from, :to, :on, :if, :unless, :before, :around, :after",
    );
  });

  it("should not allow implicit transitions", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({ parked: "idling" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :parked. Valid keys are: :from, :to, :on, :if, :unless, :before, :around, :after",
    );
  });

  it("should not allow except on", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({}, { exceptOn: "park" });
    });
    expect(exception.message).toEqual(
      "Unknown key: :exceptOn. Valid keys are: :from, :to, :on, :if, :unless, :before, :around, :after",
    );
  });

  it("should require on event", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({ to: "idling" });
    });
    expect(exception.message).toEqual("Must specify :on event");
  });

  it("should not allow missing from and to", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({}, { on: "ignite" });
    });
    expect(exception.message).toEqual("Must specify either :to or :from state");
  });

  it("should not allow from and to", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      stateContext.transition({ from: "parked", to: "idling" }, { on: "ignite" });
    });
    expect(exception.message).toEqual("Must specify either :to or :from state");
  });

  it("should allow to state if missing from state", () => {
    stateContext.transition({ from: "parked" }, { on: "park" });
  });

  it("should allow from state if missing to state", () => {
    stateContext.transition({ to: "idling" }, { on: "ignite" });
  });

  it("should automatically set to option with from state", () => {
    const branch: any = stateContext.transition({ from: "idling" }, { on: "park" });
    expect(branch).toBeInstanceOf(Branch);
    const stateRequirements: any = branch.stateRequirements;
    expect(stateRequirements.length).toEqual(1);
    const fromRequirement: any = stateRequirements[0].to;
    expect(fromRequirement).toBeInstanceOf(WhitelistMatcher);
    expect(fromRequirement.values).toEqual(["parked"]);
  });

  it("should automatically set from option with to state", () => {
    const branch: any = stateContext.transition({ to: "idling" }, { on: "ignite" });
    expect(branch).toBeInstanceOf(Branch);
    const stateRequirements: any = branch.stateRequirements;
    expect(stateRequirements.length).toEqual(1);
    const fromRequirement: any = stateRequirements[0].from;
    expect(fromRequirement).toBeInstanceOf(WhitelistMatcher);
    expect(fromRequirement.values).toEqual(["parked"]);
  });

  it("should allow if condition", () => {
    stateContext.transition({ to: "idling" }, { on: "park", if: "isSeatbeltOn" });
  });

  it("should allow unless condition", () => {
    stateContext.transition({ to: "idling" }, { on: "park", unless: "isSeatbeltOff" });
  });

  it("should include all transition states in machine states", () => {
    stateContext.transition({ to: "idling" }, { on: "ignite" });
    expect(machine.states.map((state: any) => state.name)).toEqual(["parked", "idling"]);
  });

  it("should include all transition events in machine events", () => {
    stateContext.transition({ to: "idling" }, { on: "ignite" });
    expect(machine.events.map((event: any) => event.name)).toEqual(["ignite"]);
  });

  it("should allow multiple events", () => {
    stateContext.transition({ to: "idling" }, { on: ["ignite", "shift_up"] });
    expect(machine.events.map((event: any) => event.name)).toEqual(["ignite", "shift_up"]);
  });
});
