import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithComplexPluralizationScopesTest", () => {
  let model: any;

  beforeEach(async () => {
    model = await newModel();
    new Machine(model, "status");
  });

  it("should create singular with scope", () => {
    expect(rbObjRespondTo(model, "withStatus")).toBeTruthy();
  });

  it("should create plural with scope", () => {
    expect(rbObjRespondTo(model, "withStatuses")).toBeTruthy();
  });
});
