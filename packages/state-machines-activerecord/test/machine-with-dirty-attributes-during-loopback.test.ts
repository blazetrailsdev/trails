import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirtyAttributesDuringLoopbackTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.event("park");
    record = await model.create();
    transition = new Transition(record, machine, "park", "parked", "parked");
    await transition.perform(false);
  });

  it("should not include state in changed attributes", () => {
    expect(record.changed).toEqual([]);
  });

  it("should not track attribute changes", () => {
    expect(record.changes.get("state") ?? null).toBeNull();
  });
});
