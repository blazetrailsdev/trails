import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { ActiveRecord, DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { addColumn, newModel, selectValue, useModels } from "./test-helper.js";

useModels();

describe("MachineWithIntegerColumnConversionDisabledTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    ActiveRecord.autoConvertIntegerStateAttributes = false;
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    machine = new Machine(
      model,
      "status",
      { initial: "pending", directAssignment: "deny" },
      (m: any) => {
        m.state("pending", { value: 0 });
        m.state("approved", { value: 1 });
        m.state("declined", { value: 2 });
        m.event("approve", (event: any) => {
          event.transition({ pending: "approved" });
        });
        m.event("decline", (event: any) => {
          event.transition({ pending: "declined" });
        });
      },
    );
    record = new model();
    await record.saveBang();
  });

  afterEach(() => {
    ActiveRecord.autoConvertIntegerStateAttributes = true;
  });

  it("should not register custom integer type", () => {
    expect(machine.isIntegerTypeRegistered()).toBeFalsy();
    expect(model.typeForAttribute("status").type()).toEqual("integer");
  });

  it("should read raw integer value", () => {
    expect(record.status).toEqual(0);
  });

  it("machine read uses raw integer value", () => {
    expect(machine.read(record, "state")).toEqual(0);
  });

  it("status name returns symbol", () => {
    expect(record.statusName).toEqual("pending");
  });

  // PERMANENT-SKIP: a Ruby Symbol is a JS string, which the integer type casts with to_i
  it.skip("should refuse unconverted state name assignment", async () => {
    await assertRaises(DirectStateAssignment, () => (record.status = "approved"));
    expect(record.status).toEqual(0);
  });

  it("transition fires correctly with raw integer values", async () => {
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

  it("plural scope uses raw integer relation condition", () => {
    expect(model.withStatuses("pending", "declined").whereValuesHash()).toEqual({ status: [0, 2] });
  });

  it("without scope excludes records using raw integer values", async () => {
    const approved: any = new model();
    await approved.saveBang();
    await approved.approveBang();
    expect(await model.withoutStatus("approved").toA()).toInclude(record);
    expect(await model.withoutStatus("approved").toA()).not.toInclude(approved);
  });

  it("scope on custom integer attribute uses raw integer relation condition", async () => {
    const model: any = await newModel(async (klass: any) => {
      await addColumn(klass, "state_cd", "integer", { default: 1 });
    });
    model.stateMachine("state", { attribute: "state_cd", initial: "enabled" }, (m: any) => {
      m.state("disabled", { value: 0 });
      m.state("enabled", { value: 1 });
    });
    expect(model.withState("enabled").whereValuesHash()).toEqual({ state_cd: 1 });
  });

  it("should persist raw integer on save", async () => {
    await record.approveBang();
    await record.saveBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${model.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(1);
  });
});
