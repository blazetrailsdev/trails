import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithSameColumnDefaultTest", () => {
  let model: any;
  let record: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "string", { default: "parked" });
    });
    new Machine(model, "status", { initial: "parked" });
    record = new model();
  });

  it("should use machine default", () => {
    expect(record.status).toEqual("parked");
  });

  it("should not generate a warning", () => {
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });

  afterEach(() => {
    restoreStderr();
  });
});
