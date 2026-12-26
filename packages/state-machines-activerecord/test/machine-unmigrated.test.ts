import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { beforeEach, describe, it } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineUnmigratedTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel(false);
    if (await model.tableExists()) {
      await Base.withConnection((connection) => connection.dropTable(model.tableName));
    }
  });

  it("should allow machine creation", async () => {
    await assertNothingRaised(() => new Machine(model));
  });
});
