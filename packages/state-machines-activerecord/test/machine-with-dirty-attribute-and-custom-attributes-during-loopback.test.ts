import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirtyAttributeAndCustomAttributesDuringLoopbackTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "string");
    });
    machine = new Machine(model, "status", { initial: "parked" });
    machine.event("park");
    record = await model.create();
    transition = new Transition(record, machine, "park", "parked", "parked");
    await transition.perform(false);
  });

  it("should not include state in changed attributes", () => {
    expect(record.changed).toEqual([]);
  });

  it("should not track attribute changes", () => {
    expect(record.changes.get("status") ?? null).toBeNull();
  });
});
