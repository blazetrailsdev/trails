import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { Machine } from "@blazetrails/state-machines/machine";
import { InvalidTransition } from "@blazetrails/state-machines/error";

describe("InvalidTransitionWithIntegrationTest", () => {
  class Custom {
    static readonly [classModule] = true;
    errorsFor(object: any) {
      return object.errors;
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
      errors: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { integration: "custom" });
    machine.state("parked");
    machine.event("ignite");
    object = new klass();
    object.state = "parked";
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should generate a message without reasons if empty", () => {
    object.errors = "";
    const invalidTransition: any = new InvalidTransition(object, machine, "ignite");
    expect(invalidTransition.message).toEqual("Cannot transition state via :ignite from :parked");
  });

  it("should generate a message with error reasons if errors found", () => {
    object.errors = "Id is invalid, Name is invalid";
    const invalidTransition: any = new InvalidTransition(object, machine, "ignite");
    expect(invalidTransition.message).toEqual(
      "Cannot transition state via :ignite from :parked (Reason(s): Id is invalid, Name is invalid)",
    );
  });
});
