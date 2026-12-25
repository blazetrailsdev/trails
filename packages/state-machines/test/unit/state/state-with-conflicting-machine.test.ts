import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { State } from "@blazetrails/state-machines/state";

describe("StateWithConflictingMachineTest", () => {
  let klass: any;
  let stateMachine: any;
  let state: any;
  let statusMachine: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    klass = newClass();
    stateMachine = new Machine(klass, "state");
    stateMachine.states.append((state = new State(stateMachine, "parked")));
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should output warning if using different attribute", () => {
    statusMachine = new Machine(klass, "status");
    statusMachine.states.append((state = new State(statusMachine, "parked")));
    expect(stderr.string()).toEqual("State :parked for :status is already defined in :state\n");
  });

  it("should not output warning if using same attribute", () => {
    statusMachine = new Machine(klass, "status", { attribute: "state" });
    statusMachine.states.append((state = new State(statusMachine, "parked")));
    expect(stderr.string()).toEqual("");
  });

  it("should not output warning if using different namespace", () => {
    statusMachine = new Machine(klass, "status", { namespace: "alarm" });
    statusMachine.states.append((state = new State(statusMachine, "parked")));
    expect(stderr.string()).toEqual("");
  });
});
