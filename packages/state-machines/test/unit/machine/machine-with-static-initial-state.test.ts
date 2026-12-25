import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import {
  assertSmInitialState,
  assertSmState,
  assertSmStatesList,
} from "@blazetrails/state-machines/test-helper";

describe("MachineWithStaticInitialStateTest", () => {
  let klass: any;
  let machine: any;

  beforeEach(() => {
    klass = newClass();
    machine = new Machine(klass, { initial: "parked" });
  });

  it("should not have dynamic initial state", () => {
    expect(machine.isDynamicInitialState()).toBeFalsy();
  });

  it("should have an initial state", () => {
    const object: any = new klass();
    expect(machine.initialState(object).value()).toEqual("parked");
  });

  it("should write to attribute when initializing state", () => {
    const object: any = Object.create(klass.prototype);
    machine.initializeState(object);
    assertSmState(object, "parked");
  });

  it("should set initial on state object", () => {
    expect(machine.state("parked").initial).toBeTruthy();
  });

  it("should set initial state on created object", () => {
    const object: any = new klass();
    assertSmState(object, "parked");
  });

  it("should have correct initial state", () => {
    assertSmInitialState(machine, "parked");
  });

  it("should not initial state prior to initialization", () => {
    const base: any = class {
      [key: string]: any;
      stateOnInit: any = null;
      constructor() {
        this.stateOnInit = this.state;
      }
    };
    const klass: any = newClass(base);
    new Machine(klass, { initial: "parked" });
    expect(new klass().stateOnInit).toBeNull();
  });

  it("should be included in known states", () => {
    assertSmStatesList(machine, ["parked"]);
  });
});
