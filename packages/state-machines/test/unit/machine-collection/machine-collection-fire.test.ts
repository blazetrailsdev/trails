import { beforeEach, describe, expect, it } from "vitest";
import "../../test-helper.js";
import { MachineCollection } from "@blazetrails/state-machines/machine-collection";
import { Machine } from "@blazetrails/state-machines/machine";
import { InvalidEvent } from "@blazetrails/state-machines/error";
import { assertRaises } from "../../support/assertions.js";

describe("MachineCollectionFireTest", () => {
  let machines: any;
  let klass: any;
  let state: any;
  let alarmState: any;
  let object: any;
  let stateFailureRun: any;
  let alarmStateFailureRun: any;

  beforeEach(() => {
    machines = new MachineCollection();
    klass = class {
      [key: string]: any;
      saved: any = null;
      constructor() {
        this.initializeStateMachines?.();
      }
      save() {
        return (this.saved = true);
      }
    };
    machines.set(
      "state",
      (state = new Machine(klass, "state", { initial: "parked", action: "save" })),
    );
    state.event("ignite", (event: any) => event.transition({ parked: "idling" }));
    state.event("park", (event: any) => event.transition({ idling: "parked" }));
    machines.set(
      "alarm_state",
      (alarmState = new Machine(klass, "alarm_state", {
        initial: "active",
        action: "save",
        namespace: "alarm",
      })),
    );
    alarmState.event("enable", (event: any) => event.transition({ off: "active" }));
    alarmState.event("disable", (event: any) => event.transition({ active: "off" }));
    object = new klass();
  });

  it("should raise exception if invalid event specified", async () => {
    let exception: any = await assertRaises(InvalidEvent, async () => {
      await machines.fireEvents(object, "invalid");
    });
    expect(exception.event).toEqual("invalid");
    exception = await assertRaises(InvalidEvent, async () => {
      await machines.fireEvents(object, "ignite", "invalid");
    });
    expect(exception.event).toEqual("invalid");
  });

  it("should fail if any event cannot transition", async () => {
    expect(await machines.fireEvents(object, "park", "disable_alarm")).toBeFalsy();
    expect(object.state).toEqual("parked");
    expect(object.alarm_state).toEqual("active");
    expect(object.saved).toBeFalsy();
    expect(await machines.fireEvents(object, "ignite", "enable_alarm")).toBeFalsy();
    expect(object.state).toEqual("parked");
    expect(object.alarm_state).toEqual("active");
    expect(object.saved).toBeFalsy();
  });

  it("should run failure callbacks if any event cannot transition", async () => {
    stateFailureRun = alarmStateFailureRun = false;
    machines.get("state").afterFailure(() => (stateFailureRun = true));
    machines.get("alarm_state").afterFailure(() => (alarmStateFailureRun = true));
    expect(await machines.fireEvents(object, "park", "disable_alarm")).toBeFalsy();
    expect(stateFailureRun).toBeTruthy();
    expect(alarmStateFailureRun).toBeFalsy();
  });

  it("should be successful if all events transition", async () => {
    expect(await machines.fireEvents(object, "ignite", "disable_alarm")).toBeTruthy();
    expect(object.state).toEqual("idling");
    expect(object.alarm_state).toEqual("off");
    expect(object.saved).toBeTruthy();
  });

  it("should not save if skipping action", async () => {
    expect(await machines.fireEvents(object, "ignite", "disable_alarm", false)).toBeTruthy();
    expect(object.state).toEqual("idling");
    expect(object.alarm_state).toEqual("off");
    expect(object.saved).toBeFalsy();
  });
});
