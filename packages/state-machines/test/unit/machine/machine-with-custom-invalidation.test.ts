import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithCustomInvalidationTest", () => {
  class Custom {
    static readonly [classModule] = true;
    invalidate(object: any, _attribute: any, message: any, values: any = []) {
      return (object.error = (this as any).generateMessage(message, values));
    }
  }
  include(Custom, Base);
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    Integrations.register(Custom);
    klass = class {
      [key: string]: any;
      error: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, {
      integration: "custom",
      messages: { invalidTransition: "cannot %s" },
    });
    machine.state("parked");
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("generate custom message", () => {
    expect(machine.generateMessage("invalidTransition", [["event", "park"]])).toEqual(
      "cannot park",
    );
  });

  it("use custom message", () => {
    machine.invalidate(object, "state", "invalidTransition", [["event", "park"]]);
    expect(object.error).toEqual("cannot park");
  });
});
