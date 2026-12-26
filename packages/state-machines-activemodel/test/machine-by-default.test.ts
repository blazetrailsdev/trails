import { beforeEach, describe, expect, it } from "vitest";
import { Machine } from "@blazetrails/state-machines";
import { newModel } from "./test-helper.js";

describe("MachineByDefaultTest", () => {
  let model: any;
  let machine: any;

  beforeEach(() => {
    model = newModel();
    machine = new Machine(model, { integration: "active-model" });
  });

  it("should not have action", () => {
    expect(machine.action).toBeNull();
  });

  it("should use transactions", () => {
    expect(machine.useTransactions).toEqual(true);
  });

  it("should not have any before callbacks", () => {
    expect(machine.callbacks["before"].length).toEqual(0);
  });

  it("should not have any after callbacks", () => {
    expect(machine.callbacks["after"].length).toEqual(0);
  });
});
