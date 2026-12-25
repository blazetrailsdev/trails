import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithConflictingMachineNameTest", () => {
  let klass: any;
  let stateMachine: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    klass = newClass();
    stateMachine = new Machine(klass, "state");
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should output warning if name conflicts", () => {
    new State(stateMachine, "state");
    expect(stderr.string()).toMatch(
      /Instance method "isState" is already defined in #<Class:.*> :state instance helpers, use generic helper instead or set StateMachines::Machine\.ignore_method_conflicts = true\. Defining :state state machine on #<Class:.*>\./,
    );
  });
});
