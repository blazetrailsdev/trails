import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { DirectStateAssignment } from "@blazetrails/state-machines-activerecord";
import { assertRaises } from "./support/assertions.js";
import { newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithInitializedStateTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel();
    machine = new Machine(model, { initial: "parked", directAssignment: "deny" });
    machine.state("idling");
  });

  it("should allow initial state when static", () => {
    const record: any = new model({ state: "parked" });
    expect(record.state).toEqual("parked");
  });

  it("should allow initial state when dynamic", () => {
    machine.setInitialState(() => {
      return "parked";
    });
    const record: any = new model({ state: "parked" });
    expect(record.state).toEqual("parked");
  });

  it("should refuse nil state when static", async () => {
    machine.state(null);
    await assertRaises(DirectStateAssignment, () => new model({ state: null }));
  });

  it("should refuse nil state when dynamic", async () => {
    machine.state(null);
    machine.setInitialState(() => {
      return "parked";
    });
    await assertRaises(DirectStateAssignment, () => new model({ state: null }));
  });

  it("should refuse different initial state when static", async () => {
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });

  it("should refuse different initial state when using create with", async () => {
    await assertRaises(DirectStateAssignment, () => model.createWith({ state: "idling" }).new());
  });

  it("should allow initial state when using create with", () => {
    expect(model.createWith({ state: "parked" }).new().state).toEqual("parked");
  });

  it("should refuse different initial state when dynamic", async () => {
    machine.setInitialState(() => {
      return "parked";
    });
    await assertRaises(DirectStateAssignment, () => new model({ state: "idling" }));
  });
});
