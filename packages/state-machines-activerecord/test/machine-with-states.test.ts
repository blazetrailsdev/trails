import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithStatesTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model);
    machine.state("first_gear");
  });

  it("should humanize name", () => {
    expect(machine.state("first_gear").humanName()).toEqual("first gear");
  });
});
