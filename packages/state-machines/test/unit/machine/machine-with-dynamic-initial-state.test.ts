import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { newClass } from "../../support/new-class.js";

describe("MachineWithDynamicInitialStateTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      initialState: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, {
      initial: (localObject: any) => localObject.initialState || "default",
    });
    machine.state("parked", "idling", "default");
    object = new klass();
  });

  it("should have dynamic initial state", () => {
    expect(machine.isDynamicInitialState()).toBeTruthy();
  });

  it("should use the record for determining the initial state", () => {
    object.initialState = "parked";
    expect(machine.initialState(object).name).toEqual("parked");
    object.initialState = "idling";
    expect(machine.initialState(object).name).toEqual("idling");
  });

  it("should write to attribute when initializing state", () => {
    const object: any = Object.create(klass.prototype);
    object.initialState = "parked";
    machine.initializeState(object);
    expect(object.state).toEqual("parked");
  });

  it("should set initial state on created object", () => {
    expect(object.state).toEqual("default");
  });

  it("should not set initial state even if not empty", () => {
    const object: any = Object.create(klass.prototype);
    object.state = "parked";
    object.initializeStateMachines();
    expect(object.state).toEqual("parked");
  });

  it("should set initial state after initialization", () => {
    const base: any = class {
      [key: string]: any;
      stateOnInit: any = null;
      constructor() {
        this.stateOnInit = this.state;
      }
    };
    const klass: any = newClass(base);
    const machine: any = new Machine(klass, { initial: (_object: any) => "parked" });
    machine.state("parked");
    expect(new klass().stateOnInit).toBeNull();
  });

  it("should not be included in known states", () => {
    expect(machine.states.map((state: any) => state.name)).toEqual(["parked", "idling", "default"]);
  });
});
