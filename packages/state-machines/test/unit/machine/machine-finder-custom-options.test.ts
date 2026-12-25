import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineFinderCustomOptionsTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = Machine.findOrCreate(klass, "status", { initial: "parked" });
    object = new klass();
  });

  it("should use custom attribute", () => {
    expect(machine.attribute()).toEqual("status");
  });

  it("should set custom initial state", () => {
    expect(machine.initialState(object).name).toEqual("parked");
  });
});
