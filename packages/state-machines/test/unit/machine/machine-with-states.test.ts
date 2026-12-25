import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "../../support/assertions.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

describe("MachineWithStatesTest", () => {
  let klass: any;
  let machine: any;
  let parked: any;
  let idling: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    [parked, idling] = machine.state("parked", "idling");
    object = new klass();
  });

  it("should have states", () => {
    expect(machine.states.map((state: any) => state.name)).toEqual([null, "parked", "idling"]);
  });

  it("should allow state lookup by name", () => {
    expect(machine.states.get("parked")).toEqualRuby(parked);
  });

  it("should allow state lookup by value", () => {
    expect(machine.states.get("parked", "value")).toEqualRuby(parked);
  });

  it("should allow human state name lookup", () => {
    expect(klass.humanStateName("parked")).toEqual("parked");
  });

  it("should raise exception on invalid human state name lookup", async () => {
    const exception: any = await assertRaises(IndexError, () => {
      klass.humanStateName("invalid");
    });
    expect(exception.message).toEqual(":invalid is an invalid name");
  });

  it("should use stringified name for value", () => {
    expect(parked.value()).toEqual("parked");
  });

  it("should not use custom matcher", () => {
    expect(parked.matcher).toBeNull();
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.state("first_gear", { invalid: true });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :value, :cache, :if, :humanName",
    );
  });

  // PERMANENT-SKIP: a Ruby Symbol and a Ruby String are both a JS string
  it.skip("should raise exception if conflicting type used for name", () => {});

  it("should not raise exception if conflicting type is nil for name", () => {
    machine.state(null);
  });
});
