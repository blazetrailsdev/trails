import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAncestors } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { raise } from "../../support/assertions.js";

describe("StateWithValidMethodCallForCurrentStateTest", () => {
  let klass: any;
  let machine: any;
  let ancestors: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "idling" });
    ancestors = rbModAncestors(klass);
    state = machine.state("idling");
    state.context((state: any) =>
      state.defineMethod("speed", function (this: any, arg: any = null, block?: any) {
        if (block !== undefined) {
          return [arg, block()];
        } else {
          return arg;
        }
      }),
    );
    object = new klass();
  });

  it("should not raise an exception", () => {
    state.call(object, "speed", { methodMissing: () => raise(new RuntimeError()) });
  });

  it("should pass arguments through", () => {
    expect(state.call(object, "speed", { args: [1], methodMissing: () => {} })).toEqual(1);
  });

  it("should pass blocks through", () => {
    expect(state.call(object, "speed", { args: [undefined, () => 1] })).toEqual([null, 1]);
  });

  it("should pass both arguments and blocks through", () => {
    expect(state.call(object, "speed", { args: [1, () => 2], methodMissing: () => {} })).toEqual([
      1, 2,
    ]);
  });
});
