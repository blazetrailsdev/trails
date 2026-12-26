import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithSameIntegerColumnDefaultTest", () => {
  let model: any;
  let record: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 1 });
    });
    new Machine(model, "status", { initial: "parked" }, (m: any) => {
      m.state("parked", { value: 1 });
    });
    record = new model();
  });

  it("should use machine default", () => {
    expect(record.status).toEqual(1);
  });

  it("should not generate a warning", () => {
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });

  afterEach(() => {
    restoreStderr();
  });
});
