import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithSymbolicValueTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    machine.states.append((state = new State(machine, "parked", { value: "parked" })));
  });

  it("should use custom value", () => {
    expect(state.value()).toEqual("parked");
  });

  it("should not include value in description", () => {
    expect(state.description()).toEqual("parked");
  });

  it("should allow human name in description", () => {
    state.setHumanName("Parked");
    expect(state.description({ humanName: true })).toEqual("Parked");
  });

  // PERMANENT-SKIP: a Ruby Symbol and a Ruby String are both a JS string
  it.skip("should match symbolic value", () => {});

  it("should define predicate", () => {
    const object: any = new klass();
    expect(object).toRespondTo("isParked");
  });
});
