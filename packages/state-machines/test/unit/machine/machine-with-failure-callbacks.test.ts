import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineWithFailureCallbacksTest", () => {
  let klass: any;
  let machine: any;
  let event: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      callbacks: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    event = machine.event("ignite");
    object = new klass();
    object.callbacks = [];
  });

  it("should raise exception if implicit option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.afterFailure({ invalid: "valid", do: () => {} });
    });
    expect(exception.message).toEqual(
      "Unknown key: :invalid. Valid keys are: :on, :do, :if, :unless",
    );
  });

  it("should raise exception if method not specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      machine.afterFailure({ on: "ignite" });
    });
    expect(exception.message).toEqual("Method(s) for callback must be specified");
  });

  it("should invoke callbacks during failed transition", async () => {
    machine.afterFailure((localObject: any) => localObject.callbacks.push("failure"));
    await event.fire(object);
    expect(object.callbacks).toEqual(["failure"]);
  });

  it("should allow multiple callbacks", async () => {
    machine.afterFailure(
      (localObject: any) => localObject.callbacks.push("failure1"),
      (localObject: any) => localObject.callbacks.push("failure2"),
    );
    await event.fire(object);
    expect(object.callbacks).toEqual(["failure1", "failure2"]);
  });

  it("should allow multiple callbacks with requirements", async () => {
    machine.afterFailure(
      (localObject: any) => localObject.callbacks.push("failure_ignite1"),
      (localObject: any) => localObject.callbacks.push("failure_ignite2"),
      { on: "ignite" },
    );
    machine.afterFailure(
      (localObject: any) => localObject.callbacks.push("failure_park1"),
      (localObject: any) => localObject.callbacks.push("failure_park2"),
      { on: "park" },
    );
    await event.fire(object);
    expect(object.callbacks).toEqual(["failure_ignite1", "failure_ignite2"]);
  });
});
