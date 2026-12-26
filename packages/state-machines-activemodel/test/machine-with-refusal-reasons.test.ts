import { beforeEach, describe, expect, it } from "vitest";
import { Model } from "@blazetrails/activemodel";
import { Validations } from "@blazetrails/activemodel/validations";
import { include } from "@blazetrails/ruby-compat/include";
import { InvalidParallelTransition, InvalidTransition, Machine } from "@blazetrails/state-machines";
import { assertRaises } from "./support/assertions.js";
import { attrAccessor, newModel } from "./test-helper.js";

describe("MachineWithRefusalReasonsTest", () => {
  let model: any;
  let machine: any;
  let alarm: any;
  let record: any;

  class Saveable extends Model {
    declare saved: boolean;
    async save() {
      return (await this.isValid()) && (this.saved = true);
    }
  }

  beforeEach(() => {
    model = newModel((klass: any) => {
      include(klass, Validations);
      klass.attribute("alarm_state", "string");
      attrAccessor(klass, "fuelled");
      attrAccessor(klass, "abortIgnite");
      attrAccessor(klass, "jamAlarm");
      attrAccessor(klass, "saved");
      klass.validates("state", { exclusion: { in: ["blocked"] } });
    }, Saveable);
    machine = new Machine(model, { action: "save", initial: "parked" });
    machine.state("blocked");
    machine.beforeTransition({ on: "ignite" }, (otherRecord: any) => !otherRecord.abortIgnite);
    machine.event("ignite", (event: any) => {
      event.transition(
        { parked: "idling" },
        { if: (otherRecord: any) => otherRecord.fuelled !== false },
      );
    });
    machine.event("park", (event: any) => {
      event.transition({ idling: "parked" });
    });
    machine.event("block", (event: any) => {
      event.transition({ parked: "blocked" });
    });
    alarm = new Machine(model, "alarm_state", {
      action: "save",
      initial: "active",
      namespace: "alarm",
    });
    alarm.aroundTransition(
      { on: "disable" },
      async (otherRecord: any, _transition: any, block: any) => {
        if (!otherRecord.jamAlarm) {
          return await block();
        }
      },
    );
    alarm.event("disable", (event: any) => {
      event.transition({ active: "off" });
    });
    record = new model();
  });

  it("should report no transition", async () => {
    expect(await record.park()).toBe(false);
    expect(record.parkRefusal).toEqual("noTransition");
  });

  it("should keep the invalid transition error", async () => {
    await record.park();
    expect(record.errors.fullMessages).toEqual(['State cannot transition via "park"']);
  });

  it("should report guard", async () => {
    record.fuelled = false;
    expect(await record.ignite()).toBeFalsy();
    expect(record.igniteRefusal).toEqual("guard");
  });

  it("should report halted by a before transition returning false", async () => {
    record.abortIgnite = true;
    expect(await record.ignite()).toBeFalsy();
    expect(record.igniteRefusal).toEqual("halted");
    expect(record.state).toEqual("parked");
  });

  it("should report halted by an around transition that does not yield", async () => {
    record.jamAlarm = true;
    expect(await record.disableAlarm()).toBeFalsy();
    expect(await record.disableAlarmRefusal).toEqual("halted");
  });

  it("should report action failed when validation fails", async () => {
    expect(await record.block()).toBeFalsy();
    expect(record.blockRefusal).toEqual("actionFailed");
    expect(record.state).toEqual("parked");
    expect(record.saved).toBeFalsy();
  });

  it("should keep validation errors when the action fails", async () => {
    await record.block();
    expect(record.errors.fullMessages).toEqual(["State is reserved"]);
  });

  it("should clear the refusal after success", async () => {
    record.abortIgnite = true;
    await record.ignite();
    record.abortIgnite = false;
    expect(await record.ignite()).toBeTruthy();
    expect(record.igniteRefusal).toBeNull();
    expect(record.saved).toBeTruthy();
  });

  it("should carry the reason on bang", async () => {
    const error: any = await assertRaises(InvalidTransition, async () => await record.blockBang());
    expect(error.reason).toEqual("actionFailed");
    expect(error.message).toContain("State is reserved");
  });

  it("should carry halted on bang", async () => {
    record.abortIgnite = true;
    const error: any = await assertRaises(InvalidTransition, async () => await record.igniteBang());
    expect(error.reason).toEqual("halted");
    expect(error.message).toContain("Transition halted");
  });

  it("should report no transition for an event attribute", async () => {
    record.stateEvent = "park";
    expect(await record.save()).toBeFalsy();
    expect(record.parkRefusal).toEqual("noTransition");
  });

  it("should report action failed for an event attribute", async () => {
    record.stateEvent = "block";
    expect(await record.save()).toBeFalsy();
    expect(record.blockRefusal).toEqual("actionFailed");
  });

  it("should report action failed for every event in parallel", async () => {
    record.fuelled = true;
    record.save = function (this: any) {
      return false;
    };
    expect(await record.fireEvents("ignite", "disable_alarm")).toBeFalsy();
    expect(record.igniteRefusal).toEqual("actionFailed");
    expect(await record.disableAlarmRefusal).toEqual("actionFailed");
  });

  it("should report only the halting event in parallel", async () => {
    record.jamAlarm = true;
    expect(await record.fireEvents("ignite", "disable_alarm")).toBeFalsy();
    expect(record.igniteRefusal).toBeNull();
    expect(await record.disableAlarmRefusal).toEqual("halted");
  });

  it("should carry parallel reasons on bang", async () => {
    const error: any = await assertRaises(
      InvalidParallelTransition,
      async () => await record.fireEventsBang("park", "disable_alarm"),
    );
    expect(error.reasons).toEqual({ park: "noTransition" });
  });
});
