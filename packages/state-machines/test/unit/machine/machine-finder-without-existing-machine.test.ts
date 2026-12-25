import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";

describe("MachineFinderWithoutExistingMachineTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = Machine.findOrCreate(klass);
  });

  it("should accept a block", () => {
    let called: any = false;
    Machine.findOrCreate(newClass(), (machine: any) => (called = rbObjRespondTo(machine, "event")));
    expect(called).toBeTruthy();
  });

  it("should create a new machine", () => {
    expect(machine).not.toBeNull();
  });

  it("should use default state", () => {
    expect(machine.attribute()).toEqual("state");
  });
});
