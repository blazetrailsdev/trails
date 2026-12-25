import { beforeEach, chai, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import {
  assertSmEventTriggers,
  assertSmFinalState,
  assertSmInitialState,
  assertSmStatesList,
  assertSmTriggersEvent,
  refuteSmEventTriggers,
  refuteSmStateDefined,
  refuteSmTransitionAllowed,
} from "@blazetrails/state-machines/test-helper";
import { Machine } from "@blazetrails/state-machines/machine";
import { assertRaises } from "../../support/assertions.js";
import { newClass } from "../../support/new-class.js";
import { IndexError } from "@blazetrails/ruby-compat/index-error";

describe("MachineDefinitionAssertionsTest", () => {
  class Lamp {
    [key: string]: any;
    declare switch_value: any;
    static {
      extend(this, MacroMethods);
      (this as any).stateMachine(
        "switch",
        { attribute: "switch_value", initial: "off" },
        (machine: any) => {
          machine.event("flip", (event: any) =>
            event.transition(
              new Map([
                ["off", "on"],
                ["on", "off"],
              ]),
            ),
          );
          machine.event("smash", (event: any) =>
            event.transition({ from: event.all, to: "broken" }),
          );
          machine.event("stay", (event: any) =>
            event.transition({ from: event.all, to: event.same }),
          );
        },
      );
    }
    constructor() {
      this.initializeStateMachines?.();
    }
  }
  let machine: any;
  async function assertAssertionFails(block: any) {
    await assertRaises(chai.AssertionError, block);
  }

  beforeEach(() => {
    machine = (Lamp as any).stateMachine("switch");
  });

  it("states list resolves string names", () => {
    assertSmStatesList(machine, ["off", "on", "broken"]);
  });

  it("states list fails on a missing state", async () => {
    await assertAssertionFails(() => assertSmStatesList(machine, ["off", "on"]));
  });

  it("states list includes nil only when expected", () => {
    const machine: any = new Machine(newClass(), (machine: any) => machine.state("parked"));
    assertSmStatesList(machine, ["parked"]);
    assertSmStatesList(machine, [null, "parked"]);
  });

  it("state not defined resolves string names", async () => {
    await assertAssertionFails(() => refuteSmStateDefined(machine, "on"));
    refuteSmStateDefined(machine, "dimmed");
  });

  it("initial state resolves string names", () => {
    assertSmInitialState(machine, "off");
  });

  it("initial state does not define states", () => {
    expect(() => {
      assertSmInitialState(machine, "dimmed");
    }).toThrow(IndexError);
    expect(machine.states.get("dimmed")).toBeNull();
  });

  it("final state", async () => {
    assertSmFinalState(machine, "broken");
    await assertAssertionFails(() => assertSmFinalState(machine, "on"));
  });

  it("transition not allowed on a missing branch", () => {
    refuteSmTransitionAllowed(machine, { from: "broken", to: "on", on: "flip" });
  });

  it("transition not allowed fails on a branch", async () => {
    await assertAssertionFails(() =>
      refuteSmTransitionAllowed(machine, { from: "off", to: "on", on: "flip" }),
    );
  });

  it("transition not allowed fails on a loopback", async () => {
    await assertAssertionFails(() =>
      refuteSmTransitionAllowed(machine, { from: "on", to: "on", on: "stay" }),
    );
  });

  it("transition not allowed raises on unknown names", () => {
    expect(() => {
      refuteSmTransitionAllowed(machine, { from: "off", to: "on", on: "toggle" });
    }).toThrow(IndexError);
  });

  it("event triggers reads the machine attribute", async () => {
    await assertSmEventTriggers(new Lamp(), "flip", "switch");
  });

  it("event not triggers reads the machine attribute", async () => {
    await assertAssertionFails(() => refuteSmEventTriggers(new Lamp(), "flip", "switch"));
  });

  it("triggers event resolves string event names", async () => {
    const lamp: any = new Lamp();
    await assertSmTriggersEvent(lamp, "flip", { machineName: "switch" }, () => lamp.flip());
  });
});
