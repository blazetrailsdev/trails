import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { captureStderr, restoreStderr } from "../../support/stderr.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { Event } from "@blazetrails/state-machines/event";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { InvalidTransition } from "@blazetrails/state-machines/error";

describe("EventWithConflictingHelpersAfterDefinitionTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;
  let stderr: any;

  beforeEach(() => {
    stderr = captureStderr();
    klass = class {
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
    machine = new Machine(klass);
    machine.events.append((event = new Event(machine, "ignite")));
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

  it("should allow super chaining", async () => {
    rbModDefineMethod(klass, "canIgnite", function canIgnite(this: any) {
      return rbCallSuper(this, canIgnite);
    });
    rbModDefineMethod(klass, "igniteTransition", function igniteTransition(this: any) {
      return rbCallSuper(this, igniteTransition);
    });
    rbModDefineMethod(klass, "ignite", async function ignite(this: any) {
      return await rbCallSuper(this, ignite);
    });
    rbModDefineMethod(klass, "igniteBang", function igniteBang(this: any) {
      return rbCallSuper(this, igniteBang);
    });
    expect(await object.canIgnite()).toBeFalsy();
    expect(await object.igniteTransition()).toBeNull();
    expect(await object.ignite()).toBeFalsy();
    await expect(
      (async () => {
        await object.igniteBang();
      })(),
    ).rejects.toThrow(InvalidTransition);
  });

  it("should not output warning", () => {
    expect(stderr.string()).toEqual("");
  });
});
