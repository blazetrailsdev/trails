import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithExistingMachinesOnOwnerClassTest", () => {
  let klass: any;
  let machine: any;
  let secondMachine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    secondMachine = new Machine(klass, "status", { initial: "idling" });
    object = new klass();
  });

  it("should track each state machine", () => {
    const expected: any = { state: machine, status: secondMachine };
    expect(klass.stateMachines).toEqualRuby(expected);
  });

  it("should initialize state for both machines", () => {
    expect(object.state).toEqual("parked");
    expect(object.status).toEqual("idling");
  });
});
