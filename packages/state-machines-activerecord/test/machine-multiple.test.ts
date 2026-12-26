import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineMultipleTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "string");
    });
    new Machine(model, { initial: "parked" });
    new Machine(model, "status", { initial: "idling" });
  });

  it("should should initialize each state", () => {
    const record: any = new model();
    expect(record.state).toEqual("parked");
    expect(record.status).toEqual("idling");
  });
});
