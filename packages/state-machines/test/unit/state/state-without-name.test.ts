import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithoutNameTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, null)));
  });

  it("should have a nil name", () => {
    expect(state.name).toBeNull();
  });

  it("should have a nil qualified name", () => {
    expect(state.qualifiedName).toBeNull();
  });

  it("should have an empty human name", () => {
    expect(state.humanName()).toEqual("nil");
  });

  it("should have a nil value", () => {
    expect(state.value()).toBeNull();
  });

  it("should not redefine nil predicate", () => {
    const object: any = new klass();
    expect(object).not.toBeNull();
    expect(object).not.toRespondTo("?");
  });

  it("should have a description", () => {
    expect(state.description()).toEqual("nil");
  });

  it("should have a description using human name", () => {
    expect(state.description({ humanName: true })).toEqual("nil");
  });
});
