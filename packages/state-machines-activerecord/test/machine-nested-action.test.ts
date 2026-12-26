import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineNestedActionTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked" });
    machine.event("ignite", (event: any) => {
      event.transition({ parked: "idling" });
    });
    record = new model();
  });

  it("should allow transition prior to creation if skipping action", async () => {
    const otherRecord: any = record;
    model.beforeCreate(async () => await otherRecord.ignite(false));
    const result: any = await record.save();
    expect(result).toEqual(true);
    expect(record.state).toEqual("idling");
    await record.reload();
    expect(record.state).toEqual("idling");
  });

  it("should allow transition after creation", async () => {
    const otherRecord: any = record;
    model.afterCreate(async () => await otherRecord.ignite());
    const result: any = await record.save();
    expect(result).toEqual(true);
    expect(record.state).toEqual("idling");
    await record.reload();
    expect(record.state).toEqual("idling");
  });
});
