import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { Transition } from "@blazetrails/state-machines/transition";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDirtyAttributesTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let transition: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.event("ignite");
    machine.state("idling");
    record = await model.create();
    transition = new Transition(record, machine, "ignite", "parked", "idling");
    await transition.perform(false);
  });

  it("should include state in changed attributes", () => {
    expect(record.changed).toEqual(["state"]);
  });

  it("should track attribute change", () => {
    expect(record.changes.get("state") ?? null).toEqual(["parked", "idling"]);
  });

  it("should not reset changes on multiple transitions", async () => {
    const transition: any = new Transition(record, machine, "ignite", "idling", "idling");
    await transition.perform(false);
    expect(record.changes.get("state") ?? null).toEqual(["parked", "idling"]);
  });

  it("should not have changes when loaded from database", async () => {
    const otherRecord: any = await model.find(record.id);
    expect(otherRecord.isChanged).toBeFalsy();
  });
});
