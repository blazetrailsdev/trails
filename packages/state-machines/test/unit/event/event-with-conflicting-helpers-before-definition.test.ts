import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { rbModToS } from "@blazetrails/ruby-compat/object";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";

describe("EventWithConflictingHelpersBeforeDefinitionTest", () => {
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
      canIgnite() {
        return 0;
      }
      igniteTransition() {
        return 0;
      }
      ignite() {
        return 0;
      }
      igniteBang() {
        return 0;
      }
    };
    klass = newClass(superclass);
    machine = new Machine(klass);
    machine.events.append(new Event(machine, "ignite"));
    object = new klass();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should not redefine predicate", async () => {
    expect(await object.canIgnite()).toEqual(0);
  });

  it("should not redefine transition accessor", async () => {
    expect(await object.igniteTransition()).toEqual(0);
  });

  it("should not redefine action", async () => {
    expect(await object.ignite()).toEqual(0);
  });

  it("should not redefine bang action", async () => {
    expect(await object.igniteBang()).toEqual(0);
  });

  it("should output warning", () => {
    const expected: any = ["canIgnite", "igniteTransition", "ignite", "igniteBang"]
      .map((method: any) => {
        const location = rbObjMethod(superclass.prototype, method).sourceLocation()!.join(":");
        return `Instance method "${method}" is already defined in ${rbModToS(superclass)} at ${location}, use generic helper instead or set StateMachines::Machine.ignore_method_conflicts = true. Defining :state state machine on ${rbModToS(klass)}.\n`;
      })
      .join("");
    expect(stderr.string()).toEqualRuby(expected);
  });
});
