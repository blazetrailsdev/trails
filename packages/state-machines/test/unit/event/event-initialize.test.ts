import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Event } from "@blazetrails/state-machines/event";
import { assertRaises } from "../../support/assertions.js";

describe("EventInitializeTest", () => {
  let machine: any;

  beforeEach(() => {
    machine = new Machine(newClass());
  });

  it("should raise exception if invalid option specified", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new Event(machine, "ignite", { invalid: true });
    });
    expect(exception.message).toEqual("Unknown key: :invalid. Valid keys are: :humanName");
  });

  it("should raise exception if invalid option specified with kwargs", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new Event(machine, "ignite", null, { invalid: true });
    });
    expect(exception.message).toEqual("Unknown key: :invalid. Valid keys are: :humanName");
  });

  it("should set human name from options", () => {
    const event: any = new Event(machine, "ignite", { humanName: "Start" });
    expect(event.humanName()).toEqual("Start");
  });

  it("should set human name from kwargs", () => {
    const event: any = new Event(machine, "ignite", null, { humanName: "Start" });
    expect(event.humanName()).toEqual("Start");
  });

  it("should raise exception if invalid positional argument", async () => {
    const exception: any = await assertRaises(ArgumentError, () => {
      // @ts-expect-error invalid on purpose
      new Event(machine, "ignite", "invalid");
    });
    expect(exception.message).toEqual(
      "Unexpected positional argument in Event initialize: :invalid",
    );
  });
});
