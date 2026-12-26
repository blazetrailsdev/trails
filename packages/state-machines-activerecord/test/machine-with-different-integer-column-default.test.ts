import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { addColumn, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithDifferentIntegerColumnDefaultTest", () => {
  let model: any;
  let machine: any;
  let record: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "status", "integer", { default: 0 });
    });
    machine = new Machine(model, "status", { initial: "parked" });
    machine.state("parked", { value: 1 });
    record = new model();
  });

  it("should use machine default", () => {
    expect(record.status).toEqual(1);
  });

  it("should generate a warning", () => {
    expect(stderrIO.string()).toMatch(
      /Both Foo and its :status machine have defined a different default for "status". Use only one or the other for defining defaults to avoid unexpected behaviors\./,
    );
  });

  afterEach(() => {
    restoreStderr();
  });
});
