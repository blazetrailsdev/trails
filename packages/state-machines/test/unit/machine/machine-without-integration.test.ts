import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithoutIntegrationTest", () => {
  let klass: any;
  let machine: any;
  let object: any;
  let yielded: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    object = new klass();
  });

  it("transaction should yield", async () => {
    yielded = false;
    await machine.withinTransaction(object, () => (yielded = true));
    expect(yielded).toBeTruthy();
  });

  it("invalidation should do nothing", () => {
    expect(
      machine.invalidate(object, "state", "invalid_transition", [["event", "park"]]),
    ).toBeUndefined();
  });

  it("reset should do nothing", async () => {
    expect(await machine.reset(object)).toBeUndefined();
  });

  it("errors for should be empty", () => {
    expect(machine.errorsFor(object)).toEqual("");
  });

  it("should not ignore method conflicts", () => {
    expect(machine.isIgnoreMethodConflict("parked?")).toBeFalsy();
  });
});
