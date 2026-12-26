import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Base } from "../../../../lib/base.js";
import { SQLite3Adapter } from "../../../../lib/connection-adapters/sqlite3-adapter.js";
import { ReadOnlyError } from "../../../../lib/errors.js";
import { Result } from "../../../../lib/result.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { currentAdapter } from "../../../support/adapter-helper.js";
import { Thread } from "@blazetrails/ruby-compat";

let adapter: SQLite3Adapter;

fixtures([]);

beforeEach(async () => {
  adapter = new SQLite3Adapter({ database: ":memory:" });
  await adapter.execute(`CREATE TABLE "pq" ("id" INTEGER PRIMARY KEY, "nick" TEXT)`);
});

afterEach(async () => {
  await adapter.execute(`DROP TABLE IF EXISTS "pq"`).catch(() => undefined);
  await adapter.execute(`DROP TABLE IF EXISTS "pq_ddl"`).catch(() => undefined);
  await adapter.disconnectBang();
});

describe.runIf(currentAdapter("SQLite3Adapter"))("SQLite3AdapterPerformQueryTest (trails)", () => {
  it("withRawConnection delivers a pending Thread#raise once the block returns", async () => {
    let started!: () => void;
    const ready = new Promise<void>((resolve) => (started = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let ran = false;
    const th = new Thread(async () => {
      started();
      await gate;
      return adapter.withRawConnection({}, () => {
        ran = true;
        return "unreached";
      });
    });
    await ready;
    th.raise("interrupted");
    release();
    await expect(th.value()).rejects.toThrow("interrupted");
    expect(ran).toBe(true);
  });

  it("a Thread#kill delivered by a nested withRawConnection passes the outer rescue", async () => {
    let started!: () => void;
    const ready = new Promise<void>((resolve) => (started = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let finished!: () => void;
    const done = new Promise<void>((resolve) => (finished = resolve));
    let after = false;
    let caught: unknown = undefined;
    const th = new Thread(async () => {
      started();
      await gate;
      try {
        await adapter.withRawConnection({}, async () => {
          await adapter.withRawConnection({}, () => "inner");
          after = true;
          return "outer";
        });
      } catch (error) {
        caught = error;
        throw error;
      } finally {
        finished();
      }
    });
    await ready;
    th.kill();
    release();
    await done;
    expect(after).toBe(false);
    expect(caught).toBeDefined();
    expect(caught).not.toBeInstanceOf(Error);
  });

  it("execute runs a non-row-returning statement and returns no rows", async () => {
    await expect(adapter.execute(`CREATE TABLE "pq_ddl" ("id" INTEGER)`)).resolves.toEqual([]);
    await expect(adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('a')`)).resolves.toEqual([]);
  });

  it("execute still returns rows for a row-returning statement", async () => {
    await adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('a')`);
    await expect(adapter.execute(`SELECT "nick" FROM "pq"`)).resolves.toEqual([{ nick: "a" }]);
  });

  it("rawExecute returns an ActiveRecord::Result carrying the statement's columns", async () => {
    const empty = (await adapter.rawExecute(`SELECT "id", "nick" FROM "pq"`, "SQL")) as Result;
    expect(empty).toBeInstanceOf(Result);
    expect(empty.columns).toEqual(["id", "nick"]);
    expect(empty.rows).toEqual([]);

    const written = (await adapter.rawExecute(
      `INSERT INTO "pq" ("nick") VALUES ('a')`,
      "SQL",
    )) as Result;
    expect(written.columns).toEqual([]);
    expect(written.rows).toEqual([]);

    const loaded = (await adapter.rawExecute(`SELECT "nick" FROM "pq"`, "SQL")) as Result;
    expect(loaded.toArray()).toEqual([{ nick: "a" }]);
  });

  it("affectedRows reports the rows changed by the last write", async () => {
    await adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('a')`);
    await adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('b')`);

    const updated = (await adapter.rawExecute(`UPDATE "pq" SET "nick" = 'z'`, "SQL")) as Result;
    expect(adapter.affectedRows(updated)).toBe(2);

    const selected = (await adapter.rawExecute(`SELECT * FROM "pq"`, "SQL")) as Result;
    expect(adapter.affectedRows(selected)).toBe(0);
  });

  it("affectedRows is zero for DDL", async () => {
    const ddl = (await adapter.rawExecute(`CREATE TABLE "pq_ddl" ("id" INTEGER)`, "SQL")) as Result;
    expect(adapter.affectedRows(ddl)).toBe(0);
  });

  it("execute returns the rows an INSERT ... RETURNING produces", async () => {
    await expect(
      adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('a') RETURNING "id", "nick"`),
    ).resolves.toEqual([{ id: 1, nick: "a" }]);
  });

  it("insert returns the inserted id for INSERT ... RETURNING", async () => {
    const id = await adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('a')`);
    expect(id).toBe(1);

    const second = await adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('b')`);
    expect(second).toBe(2);
  });

  it("returns distinct insert ids for concurrent inserts", async () => {
    const n = 25;
    const ids = await Promise.all(
      Array.from({ length: n }, (_, i) =>
        adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('n${i}')`),
      ),
    );
    expect(new Set(ids).size).toBe(n);
    expect([...ids].sort((a, b) => Number(a) - Number(b))).toEqual(
      Array.from({ length: n }, (_, i) => i + 1),
    );
  });

  it("serializes statements queued on one connection", async () => {
    const withRawConnection = adapter.withRawConnection.bind(adapter);
    let inside = 0;
    let arrivals = 0;
    const served: number[] = [];
    adapter.withRawConnection = (options, block) => {
      const arrival = arrivals++;
      return withRawConnection(options, async (raw) => {
        inside += 1;
        expect(inside).toBe(1);
        served.push(arrival);
        await new Promise((resolve) => setTimeout(resolve, 0));
        try {
          return await block(raw);
        } finally {
          inside -= 1;
        }
      });
    };

    await Promise.all(
      Array.from({ length: 25 }, async (_unused, i) => {
        for (let stagger = 0; stagger < i % 4; stagger++) await Promise.resolve();
        await adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('n${i}')`);
      }),
    );

    expect(served).toEqual(Array.from({ length: arrivals }, (_unused, i) => i));
  });

  it("does not let a late statement barge ahead of one already queued", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const held = adapter.lock.synchronize(() => gate);

    const queued = adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('queued')`);
    for (let i = 0; i < 100; i++) await Promise.resolve();

    release();
    const late = adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('late')`);

    await Promise.all([held, queued, late]);
    expect(await adapter.selectValues(`SELECT "nick" FROM "pq" ORDER BY "id"`)).toEqual([
      "queued",
      "late",
    ]);
  });

  it("returns distinct insert ids for concurrent inserts inside a transaction", async () => {
    const performQuery = adapter.performQuery;
    let inside = 0;
    adapter.performQuery = async function (...args) {
      inside += 1;
      expect(inside).toBe(1);
      try {
        return await performQuery.apply(this, args);
      } finally {
        inside -= 1;
      }
    };
    const n = 25;
    const ids = await adapter.transaction(() =>
      Promise.all(
        Array.from({ length: n }, (_, i) =>
          adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('t${i}')`),
        ),
      ),
    );
    expect(new Set(ids).size).toBe(n);
    for (const [i, id] of ids!.entries()) {
      expect(await adapter.selectValue(`SELECT "nick" FROM "pq" WHERE "id" = ${Number(id)}`)).toBe(
        `t${i}`,
      );
    }
  });

  it("does not close the handle out from under a statement holding the lock", async () => {
    const closing = new SQLite3Adapter({ database: ":memory:" });

    await closing.execute(`CREATE TABLE "dc" ("id" INTEGER PRIMARY KEY)`);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const held = closing.lock.synchronize(() => gate);

    const queued = closing.insert(`INSERT INTO "dc" DEFAULT VALUES`, null, "id");
    for (let i = 0; i < 100; i++) await Promise.resolve();

    const disconnecting = closing.disconnectBang();
    expect(closing.isConnected()).toBe(true);

    release();
    await held;
    await expect(queued).resolves.toBe(1);
    await disconnecting;

    expect(closing.isConnected()).toBeFalsy();
  });

  it("reports itself inactive once the disconnect a caller awaited has returned", async () => {
    const closing = new SQLite3Adapter({ database: ":memory:" });

    await closing.execute(`CREATE TABLE "dc2" ("id" INTEGER PRIMARY KEY)`);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const held = closing.lock.synchronize(() => gate);

    const queued = closing.insert(`INSERT INTO "dc2" DEFAULT VALUES`, null, "id");
    for (let i = 0; i < 100; i++) await Promise.resolve();

    const disconnecting = closing.disconnectBang();

    release();
    await held;
    await expect(queued).resolves.toBe(1);
    await disconnecting;
    const answered = closing.active();

    expect(await answered).toBe(false);
    expect(closing.isConnected()).toBeFalsy();
  });

  it("returns the rowid of each of two RETURNING inserts issued together", async () => {
    const ids = await Promise.all([
      adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('a')`),
      adapter.insert(`INSERT INTO "pq" ("nick") VALUES ('b')`),
    ]);
    expect([...ids].sort((a, b) => Number(a) - Number(b))).toEqual([1, 2]);
  });

  it("errors when a write is routed through execute while preventing writes", async () => {
    const connection = (await Base.leaseConnection()) as unknown as SQLite3Adapter;
    await expect(
      Base.whilePreventingWrites(() =>
        connection.execute(`INSERT INTO subscribers(nick) VALUES ('pq')`),
      ),
    ).rejects.toThrow(ReadOnlyError);
  });

  it("does not prevent a read routed through execute while preventing writes", async () => {
    const connection = (await Base.leaseConnection()) as unknown as SQLite3Adapter;
    await Base.whilePreventingWrites(async () => {
      await expect(
        connection.execute(`SELECT * FROM subscribers WHERE nick = 'pq'`),
      ).resolves.toEqual([]);
    });
  });

  it("dirties the current transaction for a write routed through execute", async () => {
    await adapter.transaction(async () => {
      await adapter.execute(`INSERT INTO "pq" ("nick") VALUES ('a')`);
      expect(adapter.currentTransaction().isDirty()).toBe(true);
    });
  });

  it("dirties the current transaction for a read too", async () => {
    await adapter.transaction(async () => {
      await adapter.execute(`SELECT * FROM "pq"`);
      expect(adapter.currentTransaction().isDirty()).toBe(true);
    });
  });

  it("dirties the current transaction even when the statement raises", async () => {
    await adapter.transaction(async () => {
      await expect(
        adapter.execute(`INSERT INTO "no_such_table" ("x") VALUES (1)`),
      ).rejects.toThrow();
      expect(adapter.currentTransaction().isDirty()).toBe(true);
    });
  });
  it("internalExecute prepares when prepare is true", async () => {
    const pool = (adapter as unknown as { _statements: { get(sql: string): unknown } })._statements;
    await adapter.internalExecute(`SELECT 1`, "SQL", [], { prepare: true });
    expect(pool.get(`SELECT 1`)).toBeTruthy();
  });

  it("internalExecute does not prepare when prepare is false", async () => {
    const pool = (adapter as unknown as { _statements: { get(sql: string): unknown } })._statements;
    await adapter.internalExecute(`SELECT 2`, "SQL", [], { prepare: false });
    expect(pool.get(`SELECT 2`)).toBeFalsy();
  });
  it("internalExecute binds through to the driver", async () => {
    await adapter.internalExecute(
      `INSERT INTO "pq" ("id", "nick") VALUES (?, ?)`,
      "SQL",
      [7, "bound"],
      {},
    );
    expect(await adapter.queryValue(`SELECT "nick" FROM "pq" WHERE "id" = 7`)).toBe("bound");
  });

  it("internalExecute binds through to the driver when prepare is true", async () => {
    await adapter.internalExecute(
      `INSERT INTO "pq" ("id", "nick") VALUES (?, ?)`,
      "SQL",
      [8, "prepared"],
      {
        prepare: true,
      },
    );
    expect(await adapter.queryValue(`SELECT "nick" FROM "pq" WHERE "id" = 8`)).toBe("prepared");
  });

  it("rawExecute runs multi-statement SQL through the batch arm", async () => {
    await adapter.rawExecute(
      `INSERT INTO "pq" ("nick") VALUES ('one');\nINSERT INTO "pq" ("nick") VALUES ('two')`,
      "SQL",
      [],
      false,
      false,
      false,
      true,
      true,
    );
    expect(await adapter.queryValue(`SELECT COUNT(*) FROM "pq"`)).toBe(2);
  });

  it("executeBatch combines the statements and runs them through the batch arm", async () => {
    await adapter.executeBatch([
      `INSERT INTO "pq" ("nick") VALUES ('a')`,
      `INSERT INTO "pq" ("nick") VALUES ('b')`,
      `INSERT INTO "pq" ("nick") VALUES ('c')`,
    ]);
    expect(await adapter.queryValue(`SELECT COUNT(*) FROM "pq"`)).toBe(3);
  });
});
