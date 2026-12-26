import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineWithValidationsAndCustomAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
    });
    machine = new Machine(model, "status", { attribute: "state" });
    machine.state("parked");
    record = new model();
  });

  it("should add validation errors to custom attribute", async () => {
    record.state = "invalid";
    expect(!(await record.isValid())).toBeTruthy();
    expect(record.errors.fullMessages).toEqual(["State is invalid"]);
    record.state = "parked";
    expect(await record.isValid()).toBeTruthy();
  });
});
