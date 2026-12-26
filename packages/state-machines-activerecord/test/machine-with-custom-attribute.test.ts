import { afterEach, beforeEach, describe, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { assertRaises } from "./support/assertions.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithCustomAttributeTest", () => {
  let model: any;
  let record: any;

  beforeEach(async () => {
    captureStderr();
    model = await newModel();
    new Machine(model, "public_state", { attribute: "state" });
    record = new model();
  });

  it("should not delegate attribute predicate with different attribute", async () => {
    await assertRaises(ArgumentError, () => record.isPublicState());
  });

  afterEach(() => {
    restoreStderr();
  });
});
