import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { assertRaises } from "../../support/assertions.js";
import { rbModDefineMethod, rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { InvalidContext } from "@blazetrails/state-machines/error";

describe("MachineWithUnusualNamesTest", () => {
  it("should reject a machine name that is not an ivar name", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      void class {
        [key: string]: any;
        static {
          extend(this, MacroMethods);
          (this as any).stateMachine("has space", { initial: "parked" });
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
    });
    expect(error.message).toEqual(
      ':"has space" is not a valid state machine name: it must be usable as an instance variable name (@has space)',
    );
  });

  it("should reject it with a separate attribute", () => {
    expect(() => {
      void class {
        [key: string]: any;
        status: any = null;
        static {
          extend(this, MacroMethods);
          (this as any).stateMachine("has space", { attribute: "status", initial: "parked" });
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
    }).toThrow(ArgumentError);
  });

  it("should reject a predicate style machine name", () => {
    expect(() => {
      void class {
        [key: string]: any;
        static {
          extend(this, MacroMethods);
          (this as any).stateMachine("ready?", { initial: "parked" });
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
    }).toThrow(ArgumentError);
  });

  it("should reject an attribute core must define", async () => {
    const error: any = await assertRaises(ArgumentError, () => {
      void class {
        [key: string]: any;
        static {
          extend(this, MacroMethods);
          (this as any).stateMachine("status", { attribute: "a b", initial: "parked" });
        }
        constructor() {
          this.initializeStateMachines?.();
        }
      };
    });
    expect(error.message).toMatch(/:"a b" is not a valid state machine attribute/);
  });

  it("should accept an attribute the owner defines", () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        rbModDefineMethod(this, "a b", {
          get(this: any) {
            return this.value;
          },
          set(this: any, value: any) {
            this.value = value;
          },
        });
        (this as any).stateMachine("status", { attribute: "a b", initial: "parked" });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    expect(new klass()["a b"]).toEqual("parked");
  });

  it("should accept a keyword machine name", () => {
    const klass: any = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine("end", { initial: "parked" });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    expect(new klass().isEnd("parked")).toBeTruthy();
  });
});

describe("MachineWithUnusualActionNameTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    const base: any = class {
      [key: string]: any;
      saved: any = null;
      static {
        rbModDefineMethod(this, "save it", function (this: any) {
          return (this.saved = true);
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    klass = class extends base {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked", action: "save it" }, (machine: any) =>
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
        );
      }
    };
    object = new klass();
  });

  it("should run the event through the action", async () => {
    object.stateEvent = "ignite";
    await object["save it"]();
    expect(object.state).toEqual("idling");
    expect(object.saved).toBeTruthy();
  });

  it("should fire the event with the action", async () => {
    expect(await object.ignite()).toBeTruthy();
    expect(object.state).toEqual("idling");
    expect(object.saved).toBeTruthy();
  });
});

describe("MachineWithPrivateActionTest", () => {
  it("should keep the action private", async () => {
    const base: any = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      persist({ flush = false }: any = {}) {
        return (this._flushed = flush);
      }
    };
    const klass: any = class extends base {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked", action: "persist" }, (machine: any) =>
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
        );
      }
    };
    const object: any = new klass();
    expect(rbModMethodDefined(klass, "persist")).toBeTruthy();
    expect(await object.persist({ flush: true })).toBeTruthy();
    expect(object._flushed).toBeTruthy();
  });
});

describe("StateContextWithUnusualMethodNamesTest", () => {
  let klass: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) => {
            state.defineMethod("do it", function (this: any) {
              return "parked_did_it";
            });
            state.defineMethod("[]", function (this: any, index: any) {
              return ["parked", index];
            });
            state.defineMethod("secret", function (this: any) {
              return "parked_secret";
            });
          });
        });
      }
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    object = new klass();
  });

  it("should call a method no def can spell", () => {
    expect(object["do it"]()).toEqual("parked_did_it");
  });

  it("should call an operator method", () => {
    expect(object["[]"](3)).toEqual(["parked", 3]);
  });

  it("should scope them to the state", async () => {
    await object.ignite();
    expect(() => {
      object["do it"]();
    }).toThrow(InvalidContext);
    expect(() => {
      object["[]"](3);
    }).toThrow(InvalidContext);
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only"
  it.skip("should keep a protected method protected", () => {});
});

describe("MachineWithProtectedActionTest", () => {
  let klass: any;

  beforeEach(() => {
    const base: any = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      persist(..._args: any[]) {
        return "persisted";
      }
    };
    klass = class extends base {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked", action: "persist" }, (machine: any) =>
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" })),
        );
      }
    };
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only"
  it.skip("should keep the action protected", () => {});

  it("should still run events through it", async () => {
    const object: any = new klass();
    expect(await object.ignite()).toBeTruthy();
    expect(object.state).toEqual("idling");
  });
});
