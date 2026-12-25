import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithStatesWithCustomValuesTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    state = machine.state("parked", { value: 1 });
    object = new klass();
    object.state = 1;
  });

  it("should use custom value", () => {
    expect(state.value()).toEqual(1);
  });

  it("should allow lookup by custom value", () => {
    expect(machine.states.get(1, "value")).toEqualRuby(state);
  });
});
