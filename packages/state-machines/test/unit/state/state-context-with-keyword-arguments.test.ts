import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";

describe("StateContextWithKeywordArgumentsTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    const base: any = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      greet({ who, loud = false }: any, block: any) {
        return ["base", who, loud, block()];
      }
    };
    klass = class extends base {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) => {
            state.defineMethod(
              "greet",
              function (this: any, { who, loud = false }: any, block: any) {
                return ["parked", who, loud, block()];
              },
            );
            state.defineMethod("store", function (this: any, options: any) {
              return options;
            });
          });
        });
      }
    };
    object = new klass();
  });

  it("should forward keywords and the block", () => {
    expect(object.greet({ who: "x", loud: true }, () => 1)).toEqual(["parked", "x", true, 1]);
  });

  it("should forward them to super outside the state", async () => {
    await object.ignite();
    expect(object.greet({ who: "x" }, () => 2)).toEqual(["base", "x", false, 2]);
  });

  // PERMANENT-SKIP: a missing destructured keyword is `undefined`
  it.skip("should require missing keywords", () => {});

  it("should keep a positional hash positional", () => {
    expect(object.store({ a: 1 })).toEqual({ a: 1 });
  });
});
