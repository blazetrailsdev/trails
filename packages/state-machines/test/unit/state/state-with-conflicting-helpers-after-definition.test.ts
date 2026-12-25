import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureIo, captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("StateWithConflictingHelpersAfterDefinitionTest", () => {
  class SuperKlass {
    [key: string]: any;
    constructor() {
      this.initializeStateMachines?.();
    }
    isParked() {
      return false;
    }
  }
  let klass: any;
  let machine: any;
  let output: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    klass = newClass(SuperKlass);
    machine = new Machine(klass);
    output = captureIo(() => machine.state("parked")).join("");
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not override state predicate", () => {
    expect(object.isParked()).toBeFalsy();
  });

  it("should still allow super chaining", () => {
    rbModDefineMethod(klass, "isParked", function (this: any) {
      return rbCallSuper(this, klass.prototype.isParked);
    });
    expect(object.isParked()).toBeFalsy();
  });

  it("should output warning", () => {
    expect(output).toMatch(/Instance method "isParked" is already defined/);
  });
});
