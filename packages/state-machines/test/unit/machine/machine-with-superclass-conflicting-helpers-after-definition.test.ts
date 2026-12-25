import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";

describe("MachineWithSuperclassConflictingHelpersAfterDefinitionTest", () => {
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    superclass = newClass();
    klass = newClass(superclass);
    machine = new Machine(klass);
    machine.state("parked", "idling");
    machine.event("ignite");
    rbModDefineMethod(superclass, "isState", function (this: any) {
      return true;
    });
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should call superclass attribute predicate without arguments", () => {
    expect(object.isState()).toBeTruthy();
  });

  it("should define attribute predicate with arguments", () => {
    expect(object.isState("parked")).toBeFalsy();
  });
});
