/* eslint-disable @typescript-eslint/no-explicit-any */
import { RecordInvalid, Rollback } from "@blazetrails/activerecord";
import { include } from "@blazetrails/ruby-compat/include";
import { beforeEach, describe, expect, it } from "vitest";
import { ambientConnection } from "../../../../activerecord/test/support/rocket-tables.js";
import { AASM, InvalidTransition } from "../../../lib/aasm.js";
import { Worker } from "../../models/active-record/worker.js";
import { Record } from "../../support/record.js";
import { useTables } from "../../support/schema.js";
import { statics } from "../../support/statics.js";
import "../../test-helper.js";

class Shift extends Record {
  declare log: string[];
  declare during?: () => Promise<unknown>;
  declare beforehand?: () => Promise<unknown>;

  static {
    this.tableName = "workers";
    this.validatesPresenceOf("name");
    include(this, AASM);
    this.aasm({ column: "status", requiresLock: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", { beforeEnter: (shift: Shift) => shift.during?.() });
      aasm.event("run", { afterCommit: (shift: Shift) => shift.log.push("committed") }, (event) => {
        event.beforeTransaction((shift: Shift) => shift.beforehand?.());
        event.transitions({ from: "sleeping", to: "running" });
      });
    });
  }
}

class UnlockedShift extends Record {
  static {
    this.tableName = "workers";
    include(this, AASM);
    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => event.transitions({ from: "sleeping", to: "running" }));
    });
  }
}

class LateShift extends Record {
  static {
    this.tableName = "workers";
    include(this, AASM);
    this.aasm({ column: "status" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
    });
  }
}

useTables(Worker);

async function shift(name: string | null = "worker"): Promise<any> {
  const record = await Shift.createBang({ name: "worker" });
  record.log = [];
  await record.updateColumn("name", name);
  return record;
}

describe("overlapping saves", () => {
  it("validates one record while another skips validations", async () => {
    const skipping = await shift(null);
    const invalid = await shift(null);
    let release!: () => void;
    const entered = new Promise<void>((enter) => {
      skipping.beforehand = () => {
        enter();
        return new Promise<void>((resolve) => (release = resolve));
      };
    });

    const saving = skipping.runWithoutValidationBang();
    await entered;
    await expect(invalid.runBang()).rejects.toThrow(RecordInvalid);
    release();

    expect(await saving).toBe(true);
    expect((await invalid.reload()).isSleeping()).toBe(true);
    expect((await skipping.reload()).isRunning()).toBe(true);
  });

  it("skips validations for an event that the skipping record's callback fires", async () => {
    const skipping = await shift(null);
    const invalid = await shift(null);
    skipping.during = () => invalid.runBang();

    expect(await skipping.runWithoutValidationBang()).toBe(true);
    expect((await invalid.reload()).isRunning()).toBe(true);
    await expect(shift(null).then((record) => record.runBang())).rejects.toThrow(RecordInvalid);
  });

  it("never writes the class's configuration", async () => {
    const { config } = Shift.aasm().stateMachine;
    const skipping = await shift(null);
    const seen: unknown[] = [];
    skipping.during = async () => seen.push(config.skipValidationOnSave);
    await skipping.runWithoutValidationBang();
    expect(seen).toEqual([false]);
  });
});

describe("requiresLock", () => {
  it("refuses the second of two copies of a row", async () => {
    const first = await shift();
    const second = await Shift.find(first.id);
    second.log = [];
    expect(await first.runBang()).toBe(true);
    expect(second.isSleeping()).toBe(true);
    await expect(second.runBang()).rejects.toThrow(InvalidTransition);
  });
});

describe("without requiresLock", () => {
  it("lets both copies of a row fire the event", async () => {
    const first = await UnlockedShift.createBang({ name: "worker" });
    const second = await UnlockedShift.find(first.id);
    expect(await first.runBang()).toBe(true);
    expect(await second.runBang()).toBe(true);
  });
});

describe("afterCommit", () => {
  let record: any;
  beforeEach(async () => {
    record = await shift();
  });

  it("runs once, after the outermost transaction commits", async () => {
    await Shift.transaction(async () => {
      await Shift.transaction(() => record.runBang(), { requiresNew: true });
      expect(record.log).toEqual([]);
    });
    expect(record.log).toEqual(["committed"]);
  });

  it("does not run when the outermost transaction rolls back", async () => {
    await Shift.transaction(async () => {
      await record.runBang();
      throw new Rollback();
    });
    expect(record.log).toEqual([]);
    expect((await record.reload()).isSleeping()).toBe(true);
  });
});

it("a machine can be declared before the table's columns are loaded", async () => {
  const record = await LateShift.createBang({ name: "late" });
  expect(record.isSleeping()).toBe(true);
  expect((await statics(LateShift).sleeping().last()).id).toBe(record.id);
});

it("locks the row where the database can", async () => {
  const connection = await ambientConnection();
  const record = await shift();
  const lock = Shift.lock(true).where({ id: record.id }).toSql();
  expect(/FOR UPDATE/.test(lock)).toBe(connection.adapterName !== "SQLite");
});
