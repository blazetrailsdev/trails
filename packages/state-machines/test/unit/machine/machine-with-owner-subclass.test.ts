import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithOwnerSubclassTest", () => {
  let klass: any;
  let machine: any;
  let subclass: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    subclass = newClass(klass);
  });

  it("should have a different collection of state machines", () => {
    expect(subclass.stateMachines).not.toBe(klass.stateMachines);
  });

  it("should have the same attribute associated state machines", () => {
    expect(subclass.stateMachines).toEqualRuby(klass.stateMachines);
  });
});
