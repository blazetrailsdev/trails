import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("StateWithConflictingHelpersBeforeDefinitionTest", () => {
  let superclass: any;
  let klass: any;
  let machine: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    superclass = class {
      [key: string]: any;
      constructor() {
        this.initializeStateMachines?.();
      }
      isParked() {
        return 0;
      }
    };
    klass = newClass(superclass);
    machine = new Machine(klass);
    machine.state("parked");
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not override state predicate", () => {
    expect(object.isParked()).toEqual(0);
  });

  it("should output warning", () => {
    expect(stderr.string()).toMatch(
      /Instance method "isParked" is already defined in #<Class:.*>, use generic helper instead or set StateMachines::Machine\.ignore_method_conflicts = true\. Defining :state state machine on #<Class:.*>\./,
    );
  });
});
