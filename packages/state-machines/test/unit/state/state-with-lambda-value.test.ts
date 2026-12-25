import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithLambdaValueTest", () => {
  let klass: any;
  let args: any;
  let machine: any;
  let value: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    args = null;
    machine = new Machine(klass);
    value = (...localArgs: any[]) => {
      args = localArgs;
      return "parked";
    };
    machine.states.append((state = new State(machine, "parked", { value: value })));
  });

  it("should use evaluated value by default", () => {
    expect(state.value()).toEqual("parked");
  });

  it("should allow access to original value", () => {
    expect(state.value(false)).toEqualRuby(value);
  });

  it("should include masked value in description", () => {
    expect(state.description()).toEqual("parked (*)");
  });

  it("should not pass in any arguments", () => {
    state.value();
    expect(args).toHaveLength(0);
  });

  it("should define predicate", () => {
    const object: any = new klass();
    expect(object).toRespondTo("isParked");
  });

  it("should match evaluated value", () => {
    expect(state.matches("parked")).toBeTruthy();
  });
});
