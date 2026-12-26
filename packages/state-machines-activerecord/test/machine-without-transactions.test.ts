import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithoutTransactionsTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { useTransactions: false });
  });

  it("should not rollback transaction if false", async () => {
    await machine.withinTransaction(new model(), async () => {
      await model.create();
      return false;
    });
    expect(await model.count()).toEqual(1);
  });

  it("should not rollback transaction if true", async () => {
    await machine.withinTransaction(new model(), async () => {
      await model.create();
      return true;
    });
    expect(await model.count()).toEqual(1);
  });
});
