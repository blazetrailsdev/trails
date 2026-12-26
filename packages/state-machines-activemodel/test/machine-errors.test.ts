import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineErrorsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
    });
    machine = new Machine(model);
    record = new model();
  });

  it("should be able to describe current errors", () => {
    record.errors.add("id", "cannot be blank");
    record.errors.add("state", "is invalid");
    expect(machine.errorsFor(record).split(", ").sort()).toEqual([
      "Id cannot be blank",
      "State is invalid",
    ]);
  });

  it("should describe as halted with no errors", () => {
    expect(machine.errorsFor(record)).toEqual("Transition halted");
  });
});
