import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineWithOtherStatesTest", () => {
  let klass: any;
  let machine: any;
  let parked: any;
  let idling: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
    [parked, idling] = machine.otherStates("parked", "idling");
  });

  it("should include other states in known states", () => {
    expect(machine.states.toA()).toEqualRuby([parked, idling]);
  });

  it("should use default value", () => {
    expect(idling.value()).toEqual("idling");
  });

  it("should not create matcher", () => {
    expect(idling.matcher).toBeNull();
  });
});
