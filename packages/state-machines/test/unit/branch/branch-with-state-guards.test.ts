import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend, rbObjDup } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { Branch } from "@blazetrails/state-machines/branch";
import { Event } from "@blazetrails/state-machines/event";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("BranchWithStateGuardsTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      state1: any = null;
      state2: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("state1", { initial: "parked" }, (machine: any) =>
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
        );
        (this as any).stateMachine("state2", { initial: "off" }, (machine: any) =>
          machine.event("turn_on", (event: any) => event.transition({ off: "on" })),
        );
      }
      constructor() {
        this.state1 = "parked";
        this.state2 = "off";
        this.initializeStateMachines?.();
      }
      isConditionMet() {
        return true;
      }
    };
    object = new klass();
  });

  it("if state allows transition when state matches", async () => {
    object.state2 = "on";
    const branch: any = new Branch({ ifState: { state2: "on" } });
    expect(await branch.matches(object), "Branch should match when state2 is 'on'").toBeTruthy();
  });

  it("exposes state guard configuration for introspection", () => {
    const guards: any = {
      ifState: { state1: "parked" },
      unlessState: { state2: "on" },
      ifAllStates: { state1: "parked", state2: "off" },
      unlessAllStates: { state1: "idling", state2: "on" },
      ifAnyState: { state1: "parked", state2: "on" },
      unlessAnyState: { state1: "idling", state2: "on" },
    };
    const branch: any = new Branch(rbObjDup(guards));
    expect(
      Object.fromEntries(Object.keys(guards).map((kind) => [kind, branch[`${kind}Condition`]])),
    ).toEqual(guards);
  });

  it("state guard readers default to nil", () => {
    const branch: any = new Branch({ from: "parked", to: "idling" });
    const readers: any = [
      "ifState",
      "unlessState",
      "ifAllStates",
      "unlessAllStates",
      "ifAnyState",
      "unlessAnyState",
    ];
    expect(readers.map((kind: any) => branch[`${kind}Condition`])).toEqual(readers.map(() => null));
  });

  it("state guards lists only set guards", () => {
    const branch: any = new Branch({
      ifState: { state1: "parked" },
      unlessAnyState: { state2: "on" },
    });
    expect(branch.stateGuards).toEqual({
      ifState: { state1: "parked" },
      unlessAnyState: { state2: "on" },
    });
  });

  it("state guard is a frozen copy of the given hash", () => {
    const guard: any = { state2: "on" };
    const branch: any = new Branch({ ifState: guard });
    guard.state2 = "off";
    expect(Object.isFrozen(branch.ifStateCondition)).toBeTruthy();
    expect(branch.ifStateCondition).toEqual({ state2: "on" });
  });

  it("raises error for non hash state guard at definition", async () => {
    const event: any = new Event(klass.stateMachine("state1"), "shift");
    const error: any = await assertRaises(ArgumentError, () => {
      event.transition({ idling: "first_gear" }, { ifState: [["state2", "on"]] });
    });
    expect(error.message).toMatch(/:ifState must be a non-empty Hash/);
  });

  it("raises error for empty state guard at definition", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      new Branch({ ifAnyState: {} });
    });
    expect(error.message).toMatch(/:ifAnyState must be a non-empty Hash/);
  });

  it("if state prevents transition when state does not match", async () => {
    object.state2 = "off";
    const branch: any = new Branch({ ifState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when state2 is 'off' but 'on' is required",
    ).toBeFalsy();
  });

  it("unless state allows transition when state does not match", async () => {
    object.state2 = "off";
    const branch: any = new Branch({ unlessState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when state2 is not 'on'",
    ).toBeTruthy();
  });

  it("unless state prevents transition when state matches", async () => {
    object.state2 = "on";
    const branch: any = new Branch({ unlessState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when state2 is 'on' and that state is guarded against",
    ).toBeFalsy();
  });

  it("if all states allows transition when all states match", async () => {
    object.state1 = "idling";
    object.state2 = "on";
    const branch: any = new Branch({ ifAllStates: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when all required states are met",
    ).toBeTruthy();
  });

  it("if all states prevents transition when one state does not match", async () => {
    object.state1 = "idling";
    object.state2 = "off";
    const branch: any = new Branch({ ifAllStates: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when not all required states are met",
    ).toBeFalsy();
  });

  it("unless all states allows transition when not all states match", async () => {
    object.state1 = "idling";
    object.state2 = "off";
    const branch: any = new Branch({ unlessAllStates: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when not all specified states are met",
    ).toBeTruthy();
  });

  it("unless all states prevents transition when all states match", async () => {
    object.state1 = "idling";
    object.state2 = "on";
    const branch: any = new Branch({ unlessAllStates: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when all specified states are met",
    ).toBeFalsy();
  });

  it("if any state allows transition when one state matches", async () => {
    object.state1 = "parked";
    object.state2 = "on";
    const branch: any = new Branch({ ifAnyState: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when at least one required state is met",
    ).toBeTruthy();
  });

  it("if any state prevents transition when no states match", async () => {
    object.state1 = "parked";
    object.state2 = "off";
    const branch: any = new Branch({ ifAnyState: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when no required states are met",
    ).toBeFalsy();
  });

  it("unless any state allows transition when no states match", async () => {
    object.state1 = "parked";
    object.state2 = "off";
    const branch: any = new Branch({ unlessAnyState: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when none of the specified states are met",
    ).toBeTruthy();
  });

  it("unless any state prevents transition when one state matches", async () => {
    object.state1 = "parked";
    object.state2 = "on";
    const branch: any = new Branch({ unlessAnyState: { state1: "idling", state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when at least one specified state is met",
    ).toBeFalsy();
  });

  it("allows transition when both if and if state are met", async () => {
    object.state2 = "on";
    const branch: any = new Branch({ if: "isConditionMet", ifState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should match when both :if and :ifState conditions are met",
    ).toBeTruthy();
  });

  it("prevents transition when if is met but if state is not", async () => {
    object.state2 = "off";
    const branch: any = new Branch({ if: "isConditionMet", ifState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when :if is met but :ifState is not",
    ).toBeFalsy();
  });

  it("prevents transition when if state is met but if is not", async () => {
    object.state2 = "on";
    const branch: any = new Branch({ if: () => false, ifState: { state2: "on" } });
    expect(
      await branch.matches(object),
      "Branch should not match when :ifState is met but :if is not",
    ).toBeFalsy();
  });

  it("state guard reads custom attribute of guarded machine", async () => {
    const klass: any = class {
      [key: string]: any;
      gate_value: any = null;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine(
          "gate",
          { attribute: "gate_value", initial: "locked" },
          (machine: any) => machine.state("unlocked"),
        );
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const object: any = new klass();
    object.gate_value = "unlocked";
    expect(await new Branch({ ifState: { gate: "unlocked" } }).matches(object)).toBeTruthy();
  });

  it("raises error for nonexistent machine", async () => {
    const branch: any = new Branch({ ifState: { nonexistent_machine: "some_state" } });
    const error: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(error.message).toMatch(/State machine 'nonexistent_machine' is not defined/);
  });

  it("raises error for nonexistent state", async () => {
    const branch: any = new Branch({ ifState: { state1: "nonexistent_state" } });
    const error: any = await assertRaises(ArgumentError, async () => {
      await branch.matches(object);
    });
    expect(error.message).toMatch(
      /State 'nonexistent_state' is not defined in state machine 'state1'/,
    );
  });

  it("multiple guard types work together", async () => {
    object.state1 = "idling";
    object.state2 = "on";
    const branch: any = new Branch({
      ifState: { state1: "idling" },
      unlessState: { state2: "off" },
    });
    expect(await branch.matches(object), "Multiple guard types should work together").toBeTruthy();
  });

  it("empty state guards always match", async () => {
    const branch: any = new Branch({});
    expect(await branch.matches(object), "Branch with no guards should always match").toBeTruthy();
  });

  it("guard false bypasses state guards", async () => {
    const branch: any = new Branch({ ifState: { nonexistent_machine: "some_state" } });
    expect(
      await branch.matches(object, { guard: false }),
      "guard: false should bypass state guard validation",
    ).toBeTruthy();
  });
});
