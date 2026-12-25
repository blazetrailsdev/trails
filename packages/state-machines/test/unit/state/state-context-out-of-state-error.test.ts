import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { assertRaises } from "../../support/assertions.js";
import { InvalidContext } from "@blazetrails/state-machines/error";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("StateContextOutOfStateErrorTest", () => {
  let klass: any;
  let object: any;

  beforeEach(async () => {
    klass = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("speed", function (this: any, gear: any) {
              return gear;
            }),
          );
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    object = new klass();
    await object.ignite();
  });

  it("should raise a no method error", async () => {
    const error: any = await assertRaises(NoMethodError, () => {
      object.speed(2);
    });
    expect(error).toBeInstanceOf(InvalidContext);
  });

  it("should describe the call", async () => {
    const error: any = await assertRaises(InvalidContext, () => {
      object.speed(2);
    });
    expect([error.constantName, error.args()]).toEqual(["speed", [2]]);
  });

  it("should carry the object as receiver", async () => {
    const error: any = await assertRaises(InvalidContext, () => {
      object.speed(2);
    });
    expect(error.receiver()).toBe(object);
    expect(error.object).toBe(object);
  });

  it("should name the state", async () => {
    const error: any = await assertRaises(InvalidContext, () => {
      object.speed(2);
    });
    expect(error.message).toEqual(
      "State :idling for :state is not a valid context for calling #speed",
    );
  });
});

describe("StateContextOutOfStateArgumentsTest", () => {
  let object: any;

  beforeEach(async () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("inspectItem", function (this: any, item: any, options: any = {}) {
              return [item, options];
            }),
          );
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    object = new klass();
    await object.ignite();
  });

  it("should include keywords as no method error does", async () => {
    const error: any = await assertRaises(InvalidContext, () => {
      object.inspectItem(1, { x: 2 });
    });
    expect(error.args()).toEqual([1, { x: 2 }]);
  });

  it("should leave out empty keywords", async () => {
    const error: any = await assertRaises(InvalidContext, () => {
      object.inspectItem(1);
    });
    expect(error.args()).toEqual([1]);
  });
});

describe("StateContextOutOfStateNestedReceiverTest", () => {
  it("should keep an error raised for another receiver", async () => {
    const innerClass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("probe", function (this: any, number: any) {
              return number;
            }),
          );
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const inner: any = new innerClass();
    await inner.ignite();
    const base: any = class {
      [key: string]: any;
      static {
        rbModDefineMethod(this, "probe", function (this: any, n: any) {
          return inner.probe(n);
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    const outerClass: any = class extends base {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("probe", function (this: any, number: any) {
              return ["outer", number];
            }),
          );
        });
      }
    };
    const outer: any = new outerClass();
    await outer.ignite();
    const error: any = await assertRaises(InvalidContext, () => {
      outer.probe(1);
    });
    expect(error.receiver()).toBe(inner);
  });
});

describe("StateContextOutOfStateMethodMissingTest", () => {
  async function build({ claims }: any) {
    const object: any = new (class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        rbModDefineMethod(
          this,
          "methodMissing",
          function methodMissing(this: any, name: any, ...args: any[]) {
            if (name === "speed") {
              return ["missing", ...args];
            } else {
              return rbCallSuper(this, methodMissing, name, ...args);
            }
          },
        );
        rbModDefineMethod(
          this,
          "respondToMissing",
          function respondToMissing(this: any, name: any, includeAll: any = false) {
            return (
              (claims && name === "speed") || rbCallSuper(this, respondToMissing, name, includeAll)
            );
          },
        );
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("speed", function (this: any, gear: any) {
              return gear;
            }),
          );
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    })();
    await object.ignite();
    return object;
  }

  it("should fall through to a method missing that claims it", async () => {
    expect((await build({ claims: true })).speed(3)).toEqual(["missing", 3]);
  });

  it("should not fall through to one that does not", async () => {
    const object = await build({ claims: false });
    expect(() => object.speed(3)).toThrow(InvalidContext);
  });
});
