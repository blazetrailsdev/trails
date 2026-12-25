import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineFinderWithExistingOnSameClassTest", () => {
  let klass: any;
  let existingMachine: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    existingMachine = new Machine(klass);
    machine = Machine.findOrCreate(klass);
  });

  it("should accept a block", () => {
    let called: any = false;
    Machine.findOrCreate(klass, (machine: any) => (called = rbObjRespondTo(machine, "event")));
    expect(called).toBeTruthy();
  });

  it("should not create a new machine", () => {
    expect(existingMachine).toBe(machine);
  });

  it("should apply initial state when reopened", () => {
    existingMachine.state("parked", "idling");
    Machine.findOrCreate(klass, { initial: "idling" });
    expect(existingMachine.initialState(new klass()).name).toEqual("idling");
  });

  it("should refuse options that only apply on creation", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      Machine.findOrCreate(klass, { attribute: "status" });
    });
    expect(error.message).toMatch(/Cannot change :attribute of existing state machine :state/);
    expect(existingMachine.attribute()).toEqual("state");
  });
});
