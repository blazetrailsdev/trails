import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithStatesWithCustomHumanNamesTest", () => {
  let klass: any;
  let machine: any;
  let state: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass);
    state = machine.state("parked", { humanName: "stopped" });
  });

  it("should use custom human name", () => {
    expect(state.humanName()).toEqual("stopped");
  });

  it("should allow human state name lookup", () => {
    expect(klass.humanStateName("parked")).toEqual("stopped");
  });
});
