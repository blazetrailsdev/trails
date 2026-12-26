import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { addColumn, newModel, newSubclass, selectValue, useModels } from "./test-helper.js";

useModels();

describe("MachineWithIntegerColumnStiSubclassTest", () => {
  let base: any;
  let baseMachine: any;
  let subclass: any;
  let subclassMachine: any;
  let record: any;

  beforeEach(async () => {
    base = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    baseMachine = new Machine(base, "status", { initial: "pending" }, (m: any) => {
      m.state("pending");
      m.state("shipped");
      m.event("ship", (event: any) => {
        event.transition({ pending: "shipped" });
      });
    });
    subclass = newSubclass(base);
    subclassMachine = subclass.stateMachine("status", (m: any) => {
      m.state("returned");
      m.event("return_order", (event: any) => {
        event.transition({ shipped: "returned" });
      });
    });
    record = new subclass();
    await record.shipBang();
  });

  it("subclass machine is a copy", () => {
    expect(subclassMachine).not.toBe(baseMachine);
  });

  it("subclass added state persists its own integer", async () => {
    await record.returnOrderBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${subclass.quotedTableName()} WHERE id = ${record.id}`,
    );
    expect(Number(raw)).toEqual(2);
  });

  it("subclass added state reads back", async () => {
    await record.returnOrderBang();
    const reloaded: any = await subclass.find(record.id);
    expect(reloaded.status).toEqual("returned");
    expect(reloaded.statusName).toEqual("returned");
  });

  it("inherited states still convert on subclass", () => {
    expect(record.status).toEqual("shipped");
    expect(record.isShipped()).toBeTruthy();
  });

  it("base class type unaffected", async () => {
    const baseRecord: any = new base();
    await baseRecord.shipBang();
    const raw: any = await selectValue(
      `SELECT status FROM ${base.quotedTableName()} WHERE id = ${baseRecord.id}`,
    );
    expect(Number(raw)).toEqual(1);
    expect((await base.find(baseRecord.id)).status).toEqual("shipped");
  });
});
