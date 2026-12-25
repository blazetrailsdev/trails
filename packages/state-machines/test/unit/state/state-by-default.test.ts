import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { State } from "@blazetrails/state-machines/state";

describe("StateByDefaultTest", () => {
  let machine: any;
  let state: any;

  beforeEach(() => {
    machine = new Machine(newClass());
    machine.states.append((state = new State(machine, "parked")));
  });

  it("should have a machine", () => {
    expect(state.machine).toEqualRuby(machine);
  });

  it("should have a name", () => {
    expect(state.name).toEqual("parked");
  });

  it("should have a qualified name", () => {
    expect(state.qualifiedName).toEqual("parked");
  });

  it("should have a human name", () => {
    expect(state.humanName()).toEqual("parked");
  });

  it("should use stringify the name as the value", () => {
    expect(state.value()).toEqual("parked");
  });

  it("should not be initial", () => {
    expect(state.initial).toBeFalsy();
  });

  it("should not have a matcher", () => {
    expect(state.matcher).toBeNull();
  });

  it("should not have any methods", () => {
    const expected: any = {};
    expect(state.contextMethods).toEqualRuby(expected);
  });
});
