import { Base, StatementInvalid } from "@blazetrails/activerecord";
import type { AbstractMysqlAdapter } from "@blazetrails/activerecord/connection-adapters/abstract-mysql-adapter";
import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { fixtures } from "../../../../activerecord/test/support/use-fixtures.js";
import { AASM } from "../../../lib/aasm.js";
import { Worker } from "../../models/active-record/worker.js";
import { Record } from "../../support/record.js";
import { loadSchema } from "../../support/schema.js";
import "../../test-helper.js";

class HurriedShift extends Record {
  static {
    this.tableName = "workers";
    include(this, AASM);
    this.aasm({ column: "status", requiresLock: "FOR UPDATE NOWAIT" }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running");
      aasm.event("run", (event) => event.transitions({ from: "sleeping", to: "running" }));
    });
  }
}

describe.skipIf(!["postgresql", "mysql2"].includes(process.env.ARCONN ?? ""))(
  "requiresLock with a lock clause",
  () => {
    fixtures({}, { useTransactionalTests: false });
    loadSchema(Worker);

    it("raises when another connection holds the row's lock", async () => {
      const record = await HurriedShift.createBang({ name: "worker" });
      const config = Base.connectionDbConfig();
      const other = (await config.newConnection()) as AbstractMysqlAdapter;
      try {
        await other.beginDbTransaction();
        await other.execute(`SELECT * FROM workers WHERE id = ${record.id} FOR UPDATE`);
        await expect(record.runBang()).rejects.toThrow(StatementInvalid);
        await other.rollbackDbTransaction();
        expect(await record.reload().then((worker: typeof record) => worker.runBang())).toBe(true);
      } finally {
        await other.disconnectBang();
      }
    });
  },
);
