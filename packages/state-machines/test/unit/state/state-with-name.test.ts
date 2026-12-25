import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithNameTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "parked")));
  });

  it("should have a name", () => {
    expect(state.name).toEqual("parked");
  });

  it("should have a qualified name", () => {
    expect(state.name).toEqual("parked");
  });

  it("should have a human name", () => {
    expect(state.humanName()).toEqual("parked");
  });

  it("should use stringify the name as the value", () => {
    expect(state.value()).toEqual("parked");
  });

  it("should match stringified name", () => {
    expect(state.matches("parked")).toBeTruthy();
    expect(state.matches("idling")).toBeFalsy();
  });

  it("should not include value in description", () => {
    expect(state.description()).toEqual("parked");
  });

  it("should allow using human name in description", () => {
    state.setHumanName("Parked");
    expect(state.description({ humanName: true })).toEqual("Parked");
  });

  it("should define predicate", () => {
    expect(new klass()).toRespondTo("isParked");
  });
});
