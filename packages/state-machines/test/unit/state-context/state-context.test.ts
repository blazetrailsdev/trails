import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Validateable } from "./validateable.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { StateContext } from "@blazetrails/state-machines/state-context";

describe("StateContextTest", () => {
  let klass: any;
  let machine: any;
  let state: any;
  let stateContext: any;

  beforeEach(() => {
    klass = newClass(Validateable);
    machine = new Machine(klass, { initial: "parked" });
    state = machine.state("parked");
    stateContext = new StateContext(state);
  });

  it("should have a machine", () => {
    expect(stateContext.machine).toEqualRuby(machine);
  });

  it("should have a state", () => {
    expect(stateContext.state).toEqualRuby(state);
  });
});
