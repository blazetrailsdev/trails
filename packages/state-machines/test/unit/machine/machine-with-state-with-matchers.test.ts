import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithStateWithMatchersTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    state = machine.state("parked", { if: (value: any) => !(value === null) });
    object = new klass();
    object.state = 1;
  });

  it("should use custom matcher", () => {
    expect(state.matcher).not.toBeNull();
    expect(state.matches(1)).toBeTruthy();
    expect(state.matches(null)).toBeFalsy();
  });
});
