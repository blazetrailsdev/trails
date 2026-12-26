import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, createInState, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithStateDrivenValidationsTest", () => {
  let model: any;
  let machine: any;

  beforeEach(async () => {
    model = await newModel((klass: any) => {
      attrAccessor(klass, "seatbelt");
    });
    machine = new Machine(model);
    machine.state("first_gear", "second_gear", (state: any) => {
      state.validates("seatbelt", { presence: true });
    });
    machine.otherStates("parked");
  });

  it("should be valid if validation fails outside state scope", async () => {
    const record: any = await createInState(model, "parked");
    record.seatbelt = null;
    expect(await record.isValid()).toBeTruthy();
  });

  it("should be invalid if validation fails within state scope", async () => {
    const record: any = await createInState(model, "first_gear");
    record.seatbelt = null;
    expect(await record.isValid()).toBeFalsy();
  });

  it("should be valid if validation succeeds within state scope", async () => {
    const record: any = await createInState(model, "second_gear");
    record.seatbelt = true;
    expect(await record.isValid()).toBeTruthy();
  });
});
