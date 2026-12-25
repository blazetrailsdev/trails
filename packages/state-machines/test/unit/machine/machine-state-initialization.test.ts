import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";

describe("MachineStateInitializationTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, "state", { initial: "parked", initialize: false });
    object = new klass();
    object.state = null;
  });

  it("should set states if nil", () => {
    machine.initializeState(object);
    expect(object.state).toEqual("parked");
  });

  it("should set states if empty", () => {
    object.state = "";
    machine.initializeState(object);
    expect(object.state).toEqual("parked");
  });

  it("should not set states if not empty", () => {
    object.state = "idling";
    machine.initializeState(object);
    expect(object.state).toEqual("idling");
  });

  it("should set states if not empty and forced", () => {
    object.state = "idling";
    machine.initializeState(object, { force: true });
    expect(object.state).toEqual("parked");
  });

  it("should not set state if nil and nil is valid state", () => {
    machine.state("initial", { value: null });
    machine.initializeState(object);
    expect(object.state).toBeNull();
  });

  it("should write to hash if specified", () => {
    let hash: any;
    machine.initializeState(object, { to: (hash = {}) });
    expect(hash).toEqual({ state: "parked" });
  });

  it("should not write to object if writing to hash", () => {
    machine.initializeState(object, { to: {} });
    expect(object.state).toBeNull();
  });
});
