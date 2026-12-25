import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { newClass } from "../../support/new-class.js";
import { Machine } from "@blazetrails/state-machines/machine";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

describe("MachineCollectionStateInitializationTest", () => {
  let machines: any;
  let klass: any;
  let object: any;
  let stateInBlock: any;
  let alarmStateInBlock: any;

  beforeEach(() => {
    machines = new MachineCollection();
    klass = newClass();
    machines.set("state", new Machine(klass, "state", { initial: "parked" }));
    machines.set(
      "alarm_state",
      new Machine(klass, "alarm_state", { initial: (_object: any) => "active" }),
    );
    machines.get("alarm_state").state("active", { value: () => "active" });
    rbModDefineMethod(klass, "initialize", function (this: any) {});
    object = new klass();
    object.state = null;
    object.alarm_state = null;
  });

  it("should raise exception if invalid option specified", () => {
    expect(() => {
      machines.initializeStates(object, { invalid: true });
    }).toThrow(ArgumentError);
  });

  it("should initialize static states after block", () => {
    machines.initializeStates(object, {}, {}, () => {
      stateInBlock = object.state;
      return (alarmStateInBlock = object.alarm_state);
    });
    expect(stateInBlock).toBeNull();
    expect(alarmStateInBlock).toBeNull();
  });

  it("should initialize dynamic states after block", () => {
    machines.initializeStates(object, {}, {}, () => (alarmStateInBlock = object.alarm_state));
    expect(alarmStateInBlock).toBeNull();
    expect(object.alarm_state).toEqual("active");
  });

  it("should initialize all states without block", () => {
    machines.initializeStates(object);
    expect(object.state).toEqual("parked");
    expect(object.alarm_state).toEqual("active");
  });

  it("should skip static states if disabled", () => {
    machines.initializeStates(object, { static: false });
    expect(object.state).toBeNull();
    expect(object.alarm_state).toEqual("active");
  });

  it("should initialize existing static states by default", () => {
    object.state = "idling";
    machines.initializeStates(object);
    expect(object.state).toEqual("parked");
  });

  it("should initialize existing static states if forced", () => {
    object.state = "idling";
    machines.initializeStates(object, { static: "force" });
    expect(object.state).toEqual("parked");
  });

  it("should initialize existing static states if not forced", () => {
    object.state = "idling";
    machines.initializeStates(object, { static: true });
    expect(object.state).toEqual("parked");
  });

  it("should skip dynamic states if disabled", () => {
    machines.initializeStates(object, { dynamic: false });
    expect(object.state).toEqual("parked");
    expect(object.alarm_state).toBeNull();
  });

  it("should not initialize existing dynamic states by default", () => {
    object.alarm_state = "inactive";
    machines.initializeStates(object);
    expect(object.alarm_state).toEqual("inactive");
  });

  it("should initialize existing dynamic states if forced", () => {
    object.alarm_state = "inactive";
    machines.initializeStates(object, { dynamic: "force" });
    expect(object.alarm_state).toEqual("active");
  });

  it("should not initialize existing dynamic states if not forced", () => {
    object.alarm_state = "inactive";
    machines.initializeStates(object, { dynamic: true });
    expect(object.alarm_state).toEqual("inactive");
  });

  it("shouldnt force state given either as string or symbol", () => {
    object.state = "notparked";
    machines.initializeStates(object, {}, { state: "parked" });
    expect(object.state).toEqual("notparked");
    machines.initializeStates(object, {}, { ["state"]: "parked" });
    expect(object.state).toEqual("notparked");
  });
});
