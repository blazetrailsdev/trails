import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";

describe("MachinePersistenceTest", () => {
  let klass: any;
  let machine: any;
  let object: any;

  beforeEach(() => {
    klass = class {
      [key: string]: any;
      stateEvent: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
    };
    machine = new Machine(klass, { initial: "parked" });
    object = new klass();
  });

  it("should allow reading state", () => {
    expect(machine.read(object, "state")).toEqual("parked");
  });

  it("should allow reading custom attributes", () => {
    expect(machine.read(object, "event")).toBeNull();
    object.stateEvent = "ignite";
    expect(machine.read(object, "event")).toEqual("ignite");
  });

  it("should allow reading custom instance variables", () => {
    rbModAttrWriter(klass, "stateValue");
    object.stateValue = 1;
    expect(() => {
      machine.read(object, "value");
    }).toThrow(NoMethodError);
    expect(machine.read(object, "value", true)).toEqual(1);
  });

  it("should allow writing state", () => {
    machine.write(object, "state", "idling");
    expect(object.state).toEqual("idling");
  });

  it("should allow writing custom attributes", () => {
    machine.write(object, "event", "ignite");
    expect(object.stateEvent).toEqual("ignite");
  });

  it("should allow writing custom instance variables", () => {
    rbModAttrReader(klass, "stateValue");
    expect(() => {
      machine.write(object, "value", 1);
    }).toThrow(NoMethodError);
    expect(machine.write(object, "value", 1, true)).toEqual(1);
    expect(object.stateValue).toEqual(1);
  });
});
