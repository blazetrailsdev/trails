import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithSameAutoIndexedIntegerColumnDefaultTest", () => {
  let model: any;
  let record: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    new Machine(model, "status", { initial: "open" }, (m: any) => {
      m.state("open");
      m.state("closed");
    });
    record = new model();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should use machine default", () => {
    expect(record.status).toEqual("open");
  });

  it("should not generate a warning", () => {
    expect(stderrIO.string()).not.toMatch(/have defined a different default/);
  });
});

describe("MachineWithDifferentAutoIndexedIntegerColumnDefaultTest", () => {
  let model: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 1 });
    });
    new Machine(model, "status", { initial: "open" }, (m: any) => {
      m.state("open");
      m.state("closed");
    });
    new model();
  });

  afterEach(() => {
    restoreStderr();
  });

  it("should generate a warning", () => {
    expect(stderrIO.string()).toMatch(/have defined a different default/);
  });
});
