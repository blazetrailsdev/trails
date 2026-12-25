import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithCustomActionTest", () => {
  let machine: any;

  beforeEach(() => {
    machine = new Machine(newClass(), { action: "save" });
  });

  it("should use the custom action", () => {
    expect(machine.action).toEqual("save");
  });
});
