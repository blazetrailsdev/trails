import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";

describe("EventWithConflictingMachineTest", () => {
  let klass: any;
  let stateMachine: any;
  let stateEvent: any;
  let statusMachine: any;
  let statusEvent: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    klass = newClass();
    stateMachine = new Machine(klass, "state");
    stateMachine.state("parked", "idling");
    stateMachine.events.append((stateEvent = new Event(stateMachine, "ignite")));
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not overwrite first event", async () => {
    statusMachine = new Machine(klass, "status");
    statusMachine.state("first_gear", "second_gear");
    statusMachine.events.append((statusEvent = new Event(statusMachine, "ignite")));
    object = new klass();
    object.state = "parked";
    object.status = "first_gear";
    stateEvent.transition({ parked: "idling" });
    statusEvent.transition({ parked: "first_gear" });
    await object.ignite();
    expect(object.state).toEqual("idling");
    expect(object.status).toEqual("first_gear");
  });

  it("should output warning", () => {
    statusMachine = new Machine(klass, "status");
    statusMachine.events.append((statusEvent = new Event(statusMachine, "ignite")));
    expect(stderr.string()).toEqual("Event :ignite for :status is already defined in :state\n");
  });

  it("should not output warning if using different namespace", () => {
    statusMachine = new Machine(klass, "status", { namespace: "alarm" });
    statusMachine.events.append((statusEvent = new Event(statusMachine, "ignite")));
    expect(stderr.string()).toEqual("");
  });
});
