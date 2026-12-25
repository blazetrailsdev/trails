import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";
import { Integrations } from "@blazetrails/state-machines/integrations";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { Machine } from "@blazetrails/state-machines/machine";

class MachineCollectionFireWithValidationsIntegration {
  static readonly [classModule] = true;
  static integrationName() {
    return "custom-validation";
  }
  invalidate(object: any, _attribute: any, message: any, values: any = []) {
    return (object.errors ??= []).push((this as any).generateMessage(message, values));
  }
  reset(object: any) {
    return (object.errors = []);
  }
}
include(MachineCollectionFireWithValidationsIntegration, Base);

describe("MachineCollectionFireWithValidationsTest", () => {
  let klass: any;
  let machines: any;
  let state: any;
  let alarmState: any;
  let object: any;
  let stateFailureRun: any;
  let alarmStateFailureRun: any;

  beforeEach(() => {
    Integrations.reset();
    Integrations.register(MachineCollectionFireWithValidationsIntegration);
    klass = class {
      [key: string]: any;
      errors: any = null;
      constructor() {
        this.errors = [];
        this.initializeStateMachines?.();
      }
    };
    machines = new MachineCollection();
    machines.set(
      "state",
      (state = new Machine(klass, "state", {
        initial: "parked",
        integration: "custom-validation",
      })),
    );
    state.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    machines.set(
      "alarm_state",
      (alarmState = new Machine(klass, "alarm_state", {
        initial: "active",
        namespace: "alarm",
        integration: "custom-validation",
      })),
    );
    alarmState.event("disable", (event: any) => event.transition({ active: "off" }));
    object = new klass();
  });

  afterEach(() => {
    Integrations.reset();
  });

  it("should not invalidate if transitions exist", async () => {
    expect(await machines.fireEvents(object, "ignite", "disable_alarm")).toBeTruthy();
    expect(object.errors).toHaveLength(0);
  });

  it("should invalidate if no transitions exist", async () => {
    object.state = "idling";
    object.alarm_state = "off";
    expect(await machines.fireEvents(object, "ignite", "disable_alarm")).toBeFalsy();
    expect(object.errors).toEqual([
      'cannot transition via "ignite"',
      'cannot transition via "disable"',
    ]);
  });

  it("should run failure callbacks if no transitions exist", async () => {
    object.state = "idling";
    object.alarm_state = "off";
    stateFailureRun = alarmStateFailureRun = false;
    machines.get("state").afterFailure(() => (stateFailureRun = true));
    machines.get("alarm_state").afterFailure(() => (alarmStateFailureRun = true));
    expect(await machines.fireEvents(object, "ignite", "disable_alarm")).toBeFalsy();
    expect(stateFailureRun).toBeTruthy();
    expect(alarmStateFailureRun).toBeTruthy();
  });
});
