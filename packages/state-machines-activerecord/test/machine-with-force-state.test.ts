import { beforeEach, describe, expect, it } from "vitest";
import { RecordInvalid } from "@blazetrails/activerecord";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { DirectStateAssignment, PendingStateEvent } from "@blazetrails/state-machines-activerecord";
import { IndexError } from "@blazetrails/ruby-compat/index-error";
import { assertRaises } from "./support/assertions.js";
import { addColumn, attrAccessor, newModel, useModels } from "./test-helper.js";

useModels();

async function vehicleModel(directAssignment: "allow" | "deny"): Promise<any> {
  return newModel(async (klass: any) => {
    await addColumn(klass, "name", "string");
    attrAccessor(klass, "transitionsRun", "savesRun");

    klass.beforeSave((record: any) => {
      record.savesRun = (record.savesRun || 0) + 1;
    });

    klass.stateMachine({ initial: "parked", directAssignment }, (m: any) => {
      m.afterTransition((record: any) => {
        record.transitionsRun = (record.transitionsRun || 0) + 1;
      });

      m.event("ignite", (event: any) => event.transition({ parked: "idling" }));
      m.state("stalled");
    });
  });
}

describe("MachineWithForceStateOnDeniedMachineTest", () => {
  let model: any;
  let record: any;
  beforeEach(async () => {
    model = await vehicleModel("deny");
    record = await model.createBang();
    record.savesRun = 0;
  });

  it("should persist forced state", async () => {
    expect(await record.forceStateBang("stalled")).toBeTruthy();
    expect((await record.reload()).state).toEqual("stalled");
  });

  it("should run save callbacks but no transition callbacks", async () => {
    await record.forceStateBang("stalled");
    expect(record.savesRun).toEqual(1);
    expect(record.transitionsRun).toBeNull();
  });

  it("should accept state name as string", async () => {
    await record.forceStateBang("stalled");
    expect((await record.reload()).state).toEqual("stalled");
  });

  it("should still deny direct assignment afterwards", async () => {
    await record.forceStateBang("stalled");
    await assertRaises(DirectStateAssignment, () => (record.state = "idling"));
  });

  it("should refuse unknown state", async () => {
    await assertRaises(IndexError, async () => await record.forceStateBang("flying"));
    expect(record.state).toEqual("parked");
    expect(record.isChanged).toBeFalsy();
  });

  it("should refuse while an event is queued", async () => {
    record.stateEvent = "ignite";
    const error: any = await assertRaises(
      PendingStateEvent,
      async () => await record.forceStateBang("stalled"),
    );
    expect(error.message).toMatch(/Cannot call force_state! on/);
    expect(record.state).toEqual("parked");
  });
});

describe("MachineWithForceStateOnAllowedMachineTest", () => {
  it("should force state on allowing machine", async () => {
    const model: any = await vehicleModel("allow");
    const record: any = await model.createBang();
    await record.forceStateBang("stalled");
    expect((await record.reload()).state).toEqual("stalled");
    expect(record.transitionsRun).toBeNull();
  });
});

describe("MachineWithForceStateOnInvalidRecordTest", () => {
  it("should raise record invalid", async () => {
    const model: any = await newModel(async (klass: any) => {
      await addColumn(klass, "name", "string");
      klass.validates("name", { presence: true, on: "update" });
      klass.stateMachine({ initial: "parked", directAssignment: "deny" }, (m: any) => {
        m.state("stalled");
      });
    });
    const record: any = await model.createBang();
    await assertRaises(RecordInvalid, async () => await record.forceStateBang("stalled"));
    expect((await record.reload()).state).toEqual("parked");
  });
});

describe("MachineWithForceStateOnMultipleMachinesTest", () => {
  let model: any;
  let record: any;

  beforeEach(async () => {
    model = await newModel(async (klass: any) => {
      await addColumn(klass, "alarm_state", "string");
      klass.stateMachine({ initial: "parked", directAssignment: "deny" }, (m: any) => {
        m.state("stalled");
      });
      klass.stateMachine(
        "alarm_state",
        { initial: "active", directAssignment: "deny" },
        (m: any) => {
          m.state("off");
        },
      );
    });
    record = await model.createBang();
  });

  it("should require machine name", async () => {
    const error: any = await assertRaises(
      ArgumentError,
      async () => await record.forceStateBang("off"),
    );
    expect(error.message).toMatch(/several state machines \(:state, :alarm_state\); pass machine:/);
  });

  it("should force named machine", async () => {
    await record.forceStateBang("off", { machine: "alarm_state" });
    await record.reload();
    expect([record.state, record.alarm_state]).toEqual(["parked", "off"]);
  });

  it("should refuse unknown machine", async () => {
    const error: any = await assertRaises(
      ArgumentError,
      async () => await record.forceStateBang("off", { machine: "engine" }),
    );
    expect(error.message).toMatch(/has no state machine :engine/);
  });
});
