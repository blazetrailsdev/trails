import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAttrReader, rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("MachineWithExistingMachinesWithSameAttributesOnOwnerClassTest", () => {
  let klass: any;
  let machine: any;
  let secondMachine: any;
  let object: any;
  let firstGear: any;
  let secondGear: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    secondMachine = new Machine(klass, "public_state", { initial: "idling", attribute: "state" });
    object = new klass();
  });

  it("should track each state machine", () => {
    const expected: any = { state: machine, public_state: secondMachine };
    expect(klass.stateMachines).toEqualRuby(expected);
  });

  it("should write to state only once", () => {
    rbModAttrReader(klass, "writeCount");
    rbModDefineMethod(klass, "state", {
      set: function (this: any, _value: any) {
        this._writeCount ??= 0;
        this._writeCount += 1;
      },
    });
    const object: any = new klass();
    expect(object.writeCount).toEqual(1);
  });

  it("should initialize based on first machine", () => {
    expect(object.state).toEqual("parked");
  });

  it("should not allow second machine to initialize state", () => {
    object.state = null;
    secondMachine.initializeState(object);
    expect(object.state).toBeNull();
  });

  it("should allow transitions on both machines", async () => {
    machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    secondMachine.event("park", (event: any) => event.transition({ idling: "parked" }));
    await object.ignite();
    expect(object.state).toEqual("idling");
    await object.park();
    expect(object.state).toEqual("parked");
  });

  it("should copy new states to sibling machines", () => {
    firstGear = machine.state("first_gear");
    expect(secondMachine.state("first_gear")).toEqualRuby(firstGear);
    secondGear = secondMachine.state("second_gear");
    expect(machine.state("second_gear")).toEqualRuby(secondGear);
  });

  it("should copy all existing states to new machines", () => {
    const thirdMachine: any = new Machine(klass, "protected_state", { attribute: "state" });
    expect(thirdMachine.state("parked")).toEqualRuby(machine.state("parked"));
    expect(thirdMachine.state("idling")).toEqualRuby(machine.state("idling"));
  });
});
