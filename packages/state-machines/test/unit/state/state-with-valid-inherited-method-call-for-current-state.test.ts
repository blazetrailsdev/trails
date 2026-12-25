import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbCallSuper, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { raise } from "../../support/assertions.js";

describe("StateWithValidInheritedMethodCallForCurrentStateTest", () => {
  let superclass: any;
  let klass: any;
  let machine: any;
  let ancestors: any;
  let state: any;
  let object: any;

  beforeEach(() => {
    superclass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      speed(arg: any = null) {
        return [arg];
      }
    };
    klass = newClass(superclass);
    machine = new Machine(klass, { initial: "idling" });
    ancestors = rbModAncestors(klass);
    state = machine.state("idling");
    state.context((state: any) =>
      state.defineMethod("speed", function speed(this: any, arg: any = null) {
        return [...[arg], ...(rbCallSuper(this, speed, 2) as any[])];
      }),
    );
    object = new klass();
  });

  it("should not raise an exception", () => {
    state.call(object, "speed", { methodMissing: () => raise(new RuntimeError()) });
  });

  it("should be able to call super", () => {
    expect(state.call(object, "speed", { args: [1] })).toEqual([1, 2]);
  });

  it("should allow redefinition", () => {
    state.context((state: any) =>
      state.defineMethod("speed", function speed(this: any, arg: any = null) {
        return [...[arg], ...(rbCallSuper(this, speed, 3) as any[])];
      }),
    );
    expect(state.call(object, "speed", { args: [1] })).toEqual([1, 3]);
  });
});
