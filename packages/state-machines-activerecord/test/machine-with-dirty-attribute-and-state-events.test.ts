import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirtyAttributeAndStateEventsTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.event("ignite");
    record = await model.create();
    record.stateEvent = "ignite";
  });

  it("should not include state in changed attributes", () => {
    expect(record.changed).toEqual([]);
  });

  it("should not track attribute change", () => {
    expect(record.changes.get("state") ?? null).toBeNull();
  });
});
