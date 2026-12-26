import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { addColumn, newModel, selectValue, useModels } from "./test-helper.js";

useModels();

describe("MachineWithExplicitIntegerValuesTest", () => {
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    new Machine(model, "status", { initial: "pending", directAssignment: "deny" }, (m: any) => {
      m.state("pending", { value: 0 });
      m.state("approved", { value: 1 });
      m.state("declined", { value: 2 });
      m.event("approve", (event: any) => {
        event.transition({ pending: "approved" });
      });
      m.event("decline", (event: any) => {
        event.transition({ pending: "declined" });
      });
    });
    record = new model();
    await record.saveBang();
  });

  it("should read raw integer value", () => {
    expect(record.status).toEqual(0);
  });

  it("status name returns correct symbol", () => {
    expect(record.statusName).toEqual("pending");
  });

  it("should accept equivalent values on write", () => {
    record.status = 0;
    record.status = "0";
    expect(record.status).toEqual(0);
    expect(record.isChanged).toBeFalsy();
  });

  it("should refuse other integer on write", async () => {
    await assertRaises(DirectStateAssignment, () => (record.status = 2));
    await assertRaises(DirectStateAssignment, () => (record.status = "1"));
    expect(record.status).toEqual(0);
  });

  it("should keep raw integer on raw repair", async () => {
    await record.updateColumn("status", 2);
    expect((await record.reload()).status).toEqual(2);
    expect(record.statusName).toEqual("declined");
  });

  it("should persist explicit integer on save", async () => {
    await record.approveBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${model.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(1);
  });

  it("should reload as raw integer", async () => {
    await record.declineBang();
    const reloaded: any = await model.find(record.id);
    expect(reloaded.status).toEqual(2);
  });

  it("transition fires correctly", async () => {
    await record.approveBang();
    expect(record.status).toEqual(1);
  });

  it("predicate returns correct result", () => {
    expect(record.isPending()).toBeTruthy();
    expect(record.isApproved()).toBeFalsy();
  });

  it("scope returns correct records", async () => {
    const approved: any = new model();
    await approved.saveBang();
    await approved.approveBang();
    expect(await model.withStatus("pending").toA()).toInclude(record);
    expect(await model.withStatus("approved").toA()).toInclude(approved);
    expect(await model.withStatus("approved").toA()).not.toInclude(record);
  });

  it("scope uses raw integer relation condition", () => {
    expect(model.withStatus("approved").whereValuesHash()).toEqual({ status: 1 });
  });
});
