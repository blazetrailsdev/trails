import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirtyAttributesAndCustomAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "string");
    });
    machine = new Machine(model, "status", { initial: "parked" });
    machine.event("ignite");
    machine.state("idling");
    record = await model.create();
    transition = new Transition(record, machine, "ignite", "parked", "idling");
    await transition.perform(false);
  });

  it("should include state in changed attributes", () => {
    expect(record.changed).toEqual(["status"]);
  });

  it("should track attribute change", () => {
    expect(record.changes.get("status") ?? null).toEqual(["parked", "idling"]);
  });

  it("should not reset changes on multiple transitions", async () => {
    const transition: any = new Transition(record, machine, "ignite", "idling", "idling");
    await transition.perform(false);
    expect(record.changes.get("status") ?? null).toEqual(["parked", "idling"]);
  });
});
