import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithInitializedAliasedAttributeTest", () => {
  let model: any;
  let machine: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      klass.aliasAttribute("custom_status", "state");
    });
    machine = new Machine(model, {
      initial: "parked",
      attribute: "state",
      directAssignment: "deny",
    });
    machine.state("started");
    record = new model({ custom_status: "parked" });
  });

  it("should match original attribute value", () => {
    expect(record.isState("parked")).toBeTruthy();
    expect(record.isState("started")).toBeFalsy();
  });

  it("should refuse non initial state through alias", async () => {
    await assertRaises(DirectStateAssignment, () => new model({ custom_status: "started" }));
  });
});
