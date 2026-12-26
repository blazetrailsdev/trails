import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithValidationsAndCustomAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, "status", { attribute: "state" });
    machine.state("parked");
    record = new model();
  });

  it("should add validation errors to custom attribute", async () => {
    record = await createInState(model, "invalid");
    expect(await record.isValid()).toBeFalsy();
    expect(record.errors.fullMessages).toEqual(["State is invalid"]);
    await record.updateColumn("state", "parked");
    expect(await record.isValid()).toBeTruthy();
  });
});
