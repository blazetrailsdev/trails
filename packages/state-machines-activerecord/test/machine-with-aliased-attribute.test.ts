import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithAliasedAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.aliasAttribute("vehicle_status", "state");
    });
    machine = new Machine(model, "status", { attribute: "vehicle_status" });
    machine.state("parked");
    record = new model();
  });

  it("should check custom attribute for predicate", async () => {
    record.vehicle_status = null;
    expect(record.isStatus("parked")).toBeFalsy();
    expect(
      (await createInState(model, "parked", { column: "vehicle_status" })).isStatus("parked"),
    ).toBeTruthy();
  });
});
