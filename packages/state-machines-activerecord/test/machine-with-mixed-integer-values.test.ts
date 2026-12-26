import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, selectValue, useModels } from "./test-helper.js";

useModels();

describe("MachineWithMixedIntegerValuesTest", () => {
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    new Machine(model, "status", { initial: "pending" }, (m: any) => {
      m.state("pending");
      m.state("approved", { value: 5 });
      m.event("approve", (event: any) => {
        event.transition({ pending: "approved" });
      });
    });
    record = new model();
    await record.saveBang();
  });

  it("should read state name", () => {
    expect(record.status).toEqual("pending");
  });

  it("status name returns correct symbol", () => {
    expect(record.statusName).toEqual("pending");
  });

  it("predicate returns correct result", () => {
    expect(record.isPending()).toBeTruthy();
    expect(record.isApproved()).toBeFalsy();
  });

  it("transition fires correctly", async () => {
    await record.approveBang();
    expect(record.status).toEqual("approved");
    expect(record.isApproved()).toBeTruthy();
  });

  it("should persist explicit integer on save", async () => {
    await record.approveBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${model.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(5);
  });

  it("should reload as state name", async () => {
    await record.approveBang();
    const reloaded: any = await model.find(record.id);
    expect(reloaded.status).toEqual("approved");
    expect(reloaded.statusName).toEqual("approved");
  });
});
