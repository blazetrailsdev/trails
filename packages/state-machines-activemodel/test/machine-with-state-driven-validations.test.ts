import { beforeEach, describe, expect, it } from "vitest";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { Machine } from "@blazetrails/state-machines";
import { attrAccessor, newModel } from "./test-helper.js";

describe("MachineWithStateDrivenValidationsTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
      attrAccessor(klass, "seatbelt");
    });
    machine = new Machine(model);
    machine.state("first_gear", "second_gear", (state: any) => {
      state.validates("seatbelt", { presence: true });
    });
    machine.otherStates("parked");
  });

  it("should be valid if validation fails outside state scope", async () => {
    const record: any = new model({ state: "parked", seatbelt: null });
    expect(await record.isValid()).toBeTruthy();
  });

  it("should be invalid if validation fails within state scope", async () => {
    const record: any = new model({ state: "first_gear", seatbelt: null });
    expect(!(await record.isValid())).toBeTruthy();
  });

  it("should be valid if validation succeeds within state scope", async () => {
    const record: any = new model({ state: "second_gear", seatbelt: true });
    expect(await record.isValid()).toBeTruthy();
  });
});
