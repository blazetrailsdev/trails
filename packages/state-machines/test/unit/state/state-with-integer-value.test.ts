import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithIntegerValueTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "parked", { value: 1 })));
  });

  it("should use custom value", () => {
    expect(state.value()).toEqual(1);
  });

  it("should include value in description", () => {
    expect(state.description()).toEqual("parked (1)");
  });

  it("should allow human name in description", () => {
    state.setHumanName("Parked");
    expect(state.description({ humanName: true })).toEqual("Parked (1)");
  });

  it("should match integer value", () => {
    expect(state.matches(1)).toBeTruthy();
    expect(state.matches(2)).toBeFalsy();
  });

  it("should define predicate", () => {
    const object: any = new klass();
    expect(object).toRespondTo("isParked");
  });
});
