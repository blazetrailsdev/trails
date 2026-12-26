import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { addColumn, newModel, selectValue, useModels } from "./test-helper.js";

useModels();

describe("MachineWithIntegerColumnTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer");
    });
    machine = new Machine(model, "status", { initial: "pending", directAssignment: "deny" });
    machine.state("pending");
    machine.state("approved");
    machine.state("declined");
    machine.event("approve", (event: any) => {
      event.transition({ pending: "approved" });
    });
    machine.event("decline", (event: any) => {
      event.transition({ pending: "declined" });
    });
    record = new model();
    await record.saveBang();
  });

  it("should return state name on read", () => {
    expect(record.status).toEqual("pending");
  });

  it("should accept equivalent symbol on write", () => {
    record.status = "pending";
    expect(record.status).toEqual("pending");
    expect(record.isChanged).toBeFalsy();
  });

  it("should accept equivalent string and integer on write", () => {
    record.status = "pending";
    record.status = 0;
    expect(record.status).toEqual("pending");
    expect(record.isChanged).toBeFalsy();
  });

  it("should refuse other state on write", async () => {
    await assertRaises(DirectStateAssignment, () => (record.status = "declined"));
    await assertRaises(DirectStateAssignment, () => (record.status = 2));
    expect(record.status).toEqual("pending");
  });

  it("should persist state as integer", async () => {
    await record.approveBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${model.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(1);
  });

  it("should reload as state name", async () => {
    await record.declineBang();
    const reloaded: any = await model.find(record.id);
    expect(reloaded.status).toEqual("declined");
  });

  it("should map state name on raw repair", async () => {
    await record.updateColumn("status", "declined");
    const raw: any = await selectValue(
      `SELECT status FROM ${model.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(2);
    expect((await record.reload()).status).toEqual("declined");
  });

  it("status name returns symbol", () => {
    expect(record.statusName).toEqual("pending");
  });

  it("transition fires correctly", async () => {
    await record.approveBang();
    expect(record.status).toEqual("approved");
  });

  it("scope with status returns correct records", async () => {
    const approved: any = new model();
    await approved.saveBang();
    await approved.approveBang();
    expect(await model.withStatus("pending").toA()).toInclude(record);
    expect(await model.withStatus("pending").toA()).not.toInclude(approved);
    expect(await model.withStatus("approved").toA()).toInclude(approved);
  });
});
