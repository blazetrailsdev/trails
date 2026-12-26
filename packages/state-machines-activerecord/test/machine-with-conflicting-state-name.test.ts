import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { captureStderr, restoreStderr } from "./support/stderr.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithConflictingStateNameTest", () => {
  let model: any;
  let machine: any;
  let stderrIO: any;

  beforeEach(async () => {
    stderrIO = captureStderr();
    model = await newModel();
  });

  it("should output warning with same machine name", () => {
    machine = new Machine(model);
    machine.state("state");
    expect(stderrIO.string()).toMatch(
      /^Instance method "isState" is already defined in .+, use generic helper instead.*\n$/,
    );
  });

  it("should output warning with same machine attribute", () => {
    machine = new Machine(model, "public_state", { attribute: "state" });
    machine.state("state");
    expect(stderrIO.string()).toMatch(
      /^Instance method "isState" is already defined in .+, use generic helper instead.*\n$/,
    );
  });

  afterEach(() => {
    restoreStderr();
  });
});
