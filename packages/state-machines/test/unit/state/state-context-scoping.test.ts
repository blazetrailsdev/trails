import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import { InvalidContext } from "@blazetrails/state-machines/error";

describe("StateContextWithPrivateMethodTest", () => {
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
            state.defineMethod("reveal", function (this: any) {
              return this.secret();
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

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only"
  it.skip("should keep it private", () => {});

  it("should run it in its state", () => {
    expect(object.secret()).toEqual("parked_secret");
    expect(object.reveal()).toEqual("parked_secret");
  });

  it("should not run its state body in another state", async () => {
    await object.ignite();
    expect(() => {
      object.secret();
    }).toThrow(InvalidContext);
  });

  it("should fall through to an inherited method in another state", async () => {
    const klass: any = class extends class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      secret() {
        return "inherited";
      }
    } {
      static {
        extend(this, MacroMethods);
        (this as any).stateMachine({ initial: "parked" }, (machine: any) => {
          machine.event("ignite", (event: any) => event.transition({ parked: "idling" }));
          machine.state("parked", (state: any) =>
            state.defineMethod("secret", function (this: any) {
              return "parked_secret";
            }),
          );
        });
      }
    };
    const object: any = new klass();
    await object.ignite();
    expect(object.secret()).toEqual("inherited");
  });
});
