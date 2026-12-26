import { beforeEach, describe, expect, it } from "vitest";
import { RecordInvalid } from "@blazetrails/activerecord";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { InvalidTransition, InvalidParallelTransition, Machine } from "@blazetrails/state-machines";
import { assertRaises } from "./support/assertions.js";
import { addColumn, attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

describe("MachineWithRefusalReasonsTest", () => {
  let model: any;
  let machine: any;
  let alarm: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "alarm_state", "string");
      attrAccessor(klass, "fuelled");
      attrAccessor(klass, "abortIgnite");
      attrAccessor(klass, "jamAlarm");
      attrAccessor(klass, "refuseSave");
      klass.validates("state", { exclusion: { in: ["blocked"] } });
      klass.beforeSave((record: any) => {
        if (record.refuseSave) {
          return kernelThrow(":abort");
        }
      });
    });
    machine = new Machine(model, { initial: "parked" });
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
    alarm = new Machine(model, "alarm_state", { initial: "active", namespace: "alarm" });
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
    record = await model.createBang();
  });

  it("should report no transition", async () => {
    expect(await record.park()).toBe(false);
    expect(record.parkRefusal).toEqual("noTransition");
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
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should report halted by an around transition that does not yield", async () => {
    record.jamAlarm = true;
    expect(await record.disableAlarm()).toBeFalsy();
    expect(record.disableAlarmRefusal).toEqual("halted");
  });

  it("should report action failed when validation fails", async () => {
    expect(await record.block()).toBeFalsy();
    expect(record.blockRefusal).toEqual("actionFailed");
    expect(record.state).toEqual("parked");
  });

  it("should keep validation errors when the action fails", async () => {
    await record.block();
    expect(record.errors.fullMessages).toEqual(["State is reserved"]);
  });

  it("should report action failed when a save callback aborts", async () => {
    record.refuseSave = true;
    expect(await record.ignite()).toBeFalsy();
    expect(record.igniteRefusal).toEqual("actionFailed");
    expect((await record.reload()).state).toEqual("parked");
  });

  it("should clear the refusal after success", async () => {
    record.abortIgnite = true;
    await record.ignite();
    record.abortIgnite = false;
    expect(await record.ignite()).toBeTruthy();
    expect(record.igniteRefusal).toBeNull();
    expect((await record.reload()).state).toEqual("idling");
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
  });

  it("should report action failed when save bang raises on an event attribute", async () => {
    record.stateEvent = "block";
    await assertRaises(RecordInvalid, async () => await record.saveBang());
    expect(record.blockRefusal).toEqual("actionFailed");
  });

  it("should report halted when save bang raises on an event attribute", async () => {
    record.abortIgnite = true;
    record.stateEvent = "ignite";
    await assertRaises(RecordInvalid, async () => await record.saveBang());
    expect(record.igniteRefusal).toEqual("halted");
  });

  it("should report no transition for an event attribute", async () => {
    record.stateEvent = "park";
    expect(await record.save()).toBeFalsy();
    expect(record.parkRefusal).toEqual("noTransition");
  });

  it("should report halted for an event attribute on validation", async () => {
    record.abortIgnite = true;
    record.stateEvent = "ignite";
    expect(await record.isValid()).toBeFalsy();
    expect(record.igniteRefusal).toEqual("halted");
  });

  it("should report action failed for every event in parallel", async () => {
    record.refuseSave = true;
    expect(await record.fireEvents("ignite", "disable_alarm")).toBeFalsy();
    expect(record.igniteRefusal).toEqual("actionFailed");
    expect(record.disableAlarmRefusal).toEqual("actionFailed");
  });

  it("should report only the halting event in parallel", async () => {
    record.jamAlarm = true;
    expect(await record.fireEvents("ignite", "disable_alarm")).toBeFalsy();
    expect(record.igniteRefusal).toBeNull();
    expect(record.disableAlarmRefusal).toEqual("halted");
  });

  it("should carry parallel reasons on bang", async () => {
    const error: any = await assertRaises(
      InvalidParallelTransition,
      async () => await record.fireEventsBang("park", "disable_alarm"),
    );
    expect(error.reasons).toEqual({ park: "noTransition" });
  });

  it("should carry the halt of another machines event attribute", async () => {
    record.jamAlarm = true;
    record.alarmStateEvent = "disable";
    expect(await record.ignite()).toBeFalsy();
    expect(record.igniteRefusal).toEqual("halted");
    expect(record.disableAlarmRefusal).toEqual("halted");
  });

  it("should carry the halt of another machines event attribute on bang", async () => {
    record.jamAlarm = true;
    record.alarmStateEvent = "disable";
    const error: any = await assertRaises(InvalidTransition, async () => await record.igniteBang());
    expect(error.reason).toEqual("halted");
  });

  it("should clear refusals on reload", async () => {
    await record.park();
    await record.reload();
    expect(record.parkRefusal).toBeNull();
  });

  it("should start a dup without refusals", async () => {
    await record.park();
    const copy: any = rbObjDup(record);
    expect(copy.parkRefusal).toBeNull();
    expect(record.parkRefusal).toEqual("noTransition");
  });

  it("should not share refusals with a dup", async () => {
    await record.park();
    const copy: any = rbObjDup(record);
    copy.abortIgnite = true;
    await copy.ignite();
    expect(copy.igniteRefusal).toEqual("halted");
    expect(record.igniteRefusal).toBeNull();
  });
});
