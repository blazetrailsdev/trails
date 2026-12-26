import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineByDefaultTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model);
  });

  it("should use save as action", () => {
    expect(machine.action).toEqual("save");
  });

  it("should use transactions", () => {
    expect(machine.useTransactions).toEqual(true);
  });
});
