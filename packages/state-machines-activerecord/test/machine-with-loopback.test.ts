import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithLoopbackTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;
  let timestamp: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "updated_at", "datetime");
    });
    machine = new Machine(model, { initial: "parked" });
    machine.event("park");
    record = await model.create({ updated_at: Temporal.Now.instant().subtract({ seconds: 1 }) });
    transition = new Transition(record, machine, "park", "parked", "parked");
    timestamp = record.updated_at;
    await transition.perform();
  });

  it("should not update record", () => {
    expect(record.updated_at).toEqual(timestamp);
  });
});
