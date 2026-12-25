import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { rbObjClone } from "@blazetrails/ruby-compat/include";

describe("MachineAfterBeingCopiedTest", () => {
  let machine: any;
  let copiedMachine: any;

  beforeEach(() => {
    machine = new Machine(newClass(), "state", { initial: "parked" });
    machine.event("ignite", () => {});
    machine.beforeTransition(() => {});
    machine.afterTransition(() => {});
    machine.aroundTransition(() => {});
    machine.afterFailure(() => {});
    copiedMachine = rbObjClone(machine);
  });

  it("should not have the same collection of states", () => {
    expect(machine.states).not.toBe(copiedMachine.states);
  });

  it("should copy each state", () => {
    expect(machine.states.get("parked")).not.toBe(copiedMachine.states.get("parked"));
  });

  it("should update machine for each state", () => {
    expect(copiedMachine.states.get("parked").machine).toEqualRuby(copiedMachine);
  });

  it("should not update machine for original state", () => {
    expect(machine.states.get("parked").machine).toEqualRuby(machine);
  });

  it("should not have the same collection of events", () => {
    expect(machine.events).not.toBe(copiedMachine.events);
  });

  it("should copy each event", () => {
    expect(machine.events.get("ignite")).not.toBe(copiedMachine.events.get("ignite"));
  });

  it("should update machine for each event", () => {
    expect(copiedMachine.events.get("ignite").machine).toEqualRuby(copiedMachine);
  });

  it("should not update machine for original event", () => {
    expect(machine.events.get("ignite").machine).toEqualRuby(machine);
  });

  it("should not have the same callbacks", () => {
    expect(machine.callbacks).not.toBe(copiedMachine.callbacks);
  });

  it("should not have the same before callbacks", () => {
    expect(machine.callbacks.before).not.toBe(copiedMachine.callbacks.before);
  });

  it("should not have the same after callbacks", () => {
    expect(machine.callbacks.after).not.toBe(copiedMachine.callbacks.after);
  });

  it("should not have the same failure callbacks", () => {
    expect(machine.callbacks.failure).not.toBe(copiedMachine.callbacks.failure);
  });
});
