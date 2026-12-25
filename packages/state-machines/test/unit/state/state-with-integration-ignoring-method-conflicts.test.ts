import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("StateWithIntegrationIgnoringMethodConflictsTest", () => {
  class Custom {
    static readonly [classModule] = true;
    isIgnoreMethodConflict(method: any) {
      return method === "isParked";
    }
  }
  include(Custom, Base);
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    Integrations.register(Custom);
    stderr = captureStderr();
    superclass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      isParked() {
        return true;
      }
      isIdling() {
        return true;
      }
    };
    klass = newClass(superclass);
    machine = new Machine(klass, { integration: "custom" });
    machine.state("parked", "idling");
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
    Integrations.reset();
  });

  it("should not warn about ignored conflict", () => {
    expect(stderr.string()).not.toMatch(/"isParked"/);
  });

  it("should warn about other conflicts", () => {
    expect(stderr.string()).toMatch(/Instance method "isIdling" is already defined in #<Class:.*>/);
  });

  it("should not override ignored predicate", () => {
    expect(object.isParked()).toBeTruthy();
  });
});
