import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { State } from "@blazetrails/state-machines/state";
import { InvalidContext } from "@blazetrails/state-machines/error";
import { assertRaises, raise } from "../../support/assertions.js";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";

describe("StateWithValidMethodCallForDifferentStateTest", () => {
  let klass: any;
  let machine: any;
  let ancestors: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    ancestors = rbModAncestors(klass);
    machine.states.append((state = new State(machine, "idling")));
    state.context((state: any) =>
      state.defineMethod("speed", function (this: any) {
        return 0;
      }),
    );
    object = new klass();
  });

  it("should call method missing arg", () => {
    expect(state.call(object, "speed", { methodMissing: () => 1 })).toEqual(1);
  });

  it("should raise invalid context without a fallback", async () => {
    const exception: any = await assertRaises(InvalidContext, () => {
      state.call(object, "speed");
    });
    expect(exception.object).toEqualRuby(object);
    expect(exception.message).toEqual(
      "State nil for :state is not a valid context for calling #speed",
    );
  });

  it("should report arguments as no method error does", async () => {
    const exception: any = await assertRaises(InvalidContext, () => {
      state.call(object, "speed", { args: [1, { x: 2 }] });
    });
    expect(exception.args()).toEqual([1, { x: 2 }]);
  });

  it("should let a fallback error propagate unchanged", async () => {
    const error: any = new NoMethodError("Invalid", "speed", []);
    const raised: any = await assertRaises(NoMethodError, () => {
      state.call(object, "speed", { methodMissing: () => raise(error) });
    });
    expect(raised).toBe(error);
  });
});
