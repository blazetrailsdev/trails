import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineErrorsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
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
