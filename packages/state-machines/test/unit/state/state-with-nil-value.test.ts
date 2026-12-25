import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithNilValueTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "parked", { value: null })));
  });

  it("should have a name", () => {
    expect(state.name).toEqual("parked");
  });

  it("should have a nil value", () => {
    expect(state.value()).toBeNull();
  });

  it("should match nil values", () => {
    expect(state.matches(null)).toBeTruthy();
  });

  it("should have a description", () => {
    expect(state.description()).toEqual("parked (nil)");
  });

  it("should have a description with human name", () => {
    state.setHumanName("Parked");
    expect(state.description({ humanName: true })).toEqual("Parked (nil)");
  });

  it("should define predicate", () => {
    const object: any = new klass();
    expect(object).toRespondTo("isParked");
  });
});
