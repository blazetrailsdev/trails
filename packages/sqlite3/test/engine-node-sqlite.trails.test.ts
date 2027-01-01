import { afterEach, describe, expect, it } from "vitest";
import { File, getOs } from "@blazetrails/ruby-compat";
import { SQLite3 } from "../lib/index.js";
import { engine } from "../lib/engine/node-sqlite.js";

describe("SQLite3::Database over the node-sqlite engine", () => {
  const paths: string[] = [];
  afterEach(() => {
    for (const p of paths.splice(0)) if (File.isExist(p)) File.delete(p);
  });

  it("binds a zero-padded ?NNN placeholder by its index", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.execute("SELECT ?01", ["a"])).toEqual([["a"]]);
  });

  it("runs a batch, then reads rows and changes back through a prepared statement", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE t (a INTEGER, b TEXT); INSERT INTO t VALUES (1, 'x');");
    expect(await db.changes()).toBe(1);
    expect(await db.execute("SELECT a, b FROM t WHERE a = ?", [1])).toEqual([[1, "x"]]);
    const stmt = await db.prepare("SELECT 1; SELECT 2");
    expect(stmt.remainder).toBe(" SELECT 2");
    await stmt.close();
  });

  it("skips the busy handler for a write that would deadlock on a held read lock", async () => {
    const path = `${getOs().tmpdir()}/engine-deadlock-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1);");
    const reader = new SQLite3.Database(path, { engine });
    reader.setBusyHandlerTimeout(1000);
    await reader.execute("BEGIN DEFERRED");
    expect(await reader.execute("SELECT * FROM t")).toEqual([[1]]);
    await holder.execute("BEGIN IMMEDIATE");
    const started = performance.now();
    await expect(reader.execute("INSERT INTO t VALUES (2)")).rejects.toBeInstanceOf(
      SQLite3.BusyException,
    );
    expect(performance.now() - started).toBeLessThan(500);
    await reader.execute("ROLLBACK");
    await holder.execute("ROLLBACK");
    await holder.close();
    await reader.close();
  });

  it("calls the busy handler for a write after a statement that took no read lock", async () => {
    const path = `${getOs().tmpdir()}/engine-nodeadlock-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a);");
    const writer = new SQLite3.Database(path, { engine });
    const counts: number[] = [];
    writer.busyHandler((count) => (counts.push(count), count < 2));
    await writer.execute("BEGIN DEFERRED");
    await writer.execute("SAVEPOINT a");
    await writer.execute("PRAGMA table_xinfo(t)");
    await writer.execute("SELECT name FROM pragma_table_list WHERE name = 't'");
    await holder.execute("BEGIN IMMEDIATE");
    await expect(writer.execute("INSERT INTO t VALUES (2)")).rejects.toBeInstanceOf(
      SQLite3.BusyException,
    );
    expect(counts).toEqual([0, 1, 2]);
    await writer.execute("ROLLBACK");
    await holder.execute("ROLLBACK");
    await holder.close();
    await writer.close();
  });

  it("calls the busy handler for a COMMIT that waits on a reader after the transaction wrote", async () => {
    const path = `${getOs().tmpdir()}/engine-commitwait-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1);");
    const writer = new SQLite3.Database(path, { engine });
    const counts: number[] = [];
    writer.busyHandler((count) => (counts.push(count), count < 2));
    await writer.execute("BEGIN DEFERRED");
    await writer.execute("SELECT * FROM t");
    await writer.execute("INSERT INTO t VALUES (2)");
    await holder.execute("BEGIN");
    await holder.execute("SELECT * FROM t");
    await expect(writer.execute("COMMIT")).rejects.toBeInstanceOf(SQLite3.BusyException);
    expect(counts).toEqual([0, 1, 2]);
    await holder.execute("ROLLBACK");
    await writer.execute("ROLLBACK");
    await holder.close();
    await writer.close();
  });

  it("reads an INTEGER as a number when it is safe and as a bigint past 2^53", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.execute("SELECT 7, 9007199254740993, -9007199254740993, 1.5")).toEqual([
      [7, 9007199254740993n, -9007199254740993n, 1.5],
    ]);
    await db.close();
  });

  it("closed db behavior", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    const stmt = await SQLite3.Statement.new(db, "select 'foo'");
    await db.close();
    expect(db.isClosed()).toBe(true);
    expect(await stmt.execute()).not.toBeNull();
    await stmt.close();
  });

  it("batch last comment is processed", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(
      await db.executeBatch(`
        CREATE TABLE items (id integer PRIMARY KEY AUTOINCREMENT);
        -- omg
      `),
    ).toBeNull();
    expect((await db.prepare("-- omg")).isClosed()).toBe(true);
    await db.close();
  });

  it("raises the gem's class for a failed prepare, with the SQL", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(() => db.prepare("SELECT * FROM nope")).toThrow(SQLite3.SQLException);
    try {
      await db.prepare("SELECT * FROM nope");
    } catch (e) {
      expect((e as InstanceType<typeof SQLite3.Exception>).sql).toBe("SELECT * FROM nope");
    }
  });

  it("raises the gem's class for a failed step", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE u (a INTEGER UNIQUE); INSERT INTO u VALUES (1);");
    await expect(db.execute("INSERT INTO u VALUES (1)")).rejects.toBeInstanceOf(
      SQLite3.ConstraintException,
    );
  });

  it("raises CantOpenException for a file in a missing directory", () => {
    expect(() => new SQLite3.Database("/nonexistent-dir/x.sqlite3", { engine })).toThrow(
      SQLite3.CantOpenException,
    );
  });

  it("opens readonly when asked, as open_v2's READONLY flag", async () => {
    const db = new SQLite3.Database(":memory:", { engine, readonly: true });
    await expect(db.execute("CREATE TABLE t (a)")).rejects.toBeInstanceOf(
      SQLite3.ReadOnlyException,
    );
  });

  it("calls the busy handler with a growing count until it answers false, as retries does", async () => {
    const path = `${getOs().tmpdir()}/engine-busy-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); BEGIN EXCLUSIVE;");
    const waiter = new SQLite3.Database(path, { engine });
    const retries = 2;
    const counts: number[] = [];
    waiter.busyHandler((count) => (counts.push(count), count <= retries));
    await expect(waiter.execute("SELECT * FROM t")).rejects.toBeInstanceOf(SQLite3.BusyException);
    expect(counts).toEqual([0, 1, 2, 3]);
    await holder.executeBatch2("ROLLBACK");
    await holder.close();
    await waiter.close();
  });

  it("setBusyHandlerTimeout retries until the deadline, then raises BusyException", async () => {
    const path = `${getOs().tmpdir()}/engine-busy-timeout-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); BEGIN EXCLUSIVE;");
    const waiter = new SQLite3.Database(path, { engine });
    waiter.setBusyHandlerTimeout(20);
    const started = performance.now();
    await expect(waiter.execute("SELECT * FROM t")).rejects.toBeInstanceOf(SQLite3.BusyException);
    expect(performance.now() - started).toBeGreaterThanOrEqual(20);
    await holder.executeBatch2("ROLLBACK");
    await holder.close();
    await waiter.close();
  });

  it("reads totalChanges on a new connection to a locked database", async () => {
    const path = `${getOs().tmpdir()}/engine-busy-total-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); BEGIN EXCLUSIVE;");
    const waiter = new SQLite3.Database(path, { engine });
    waiter.setBusyHandlerTimeout(1000);
    const commit = new Promise((resolve) => setTimeout(resolve, 20)).then(() =>
      holder.executeBatch2("COMMIT"),
    );
    expect(await waiter.totalChanges()).toBe(0);
    await commit;
    await waiter.close();

    await holder.executeBatch2("BEGIN EXCLUSIVE");
    const failing = new SQLite3.Database(path, { engine });
    expect(failing.totalChanges()).toBe(0);
    await holder.executeBatch2("ROLLBACK");
    await failing.execute("INSERT INTO t VALUES (1)");
    expect(failing.totalChanges()).toBe(1);
    await holder.close();
    await failing.close();
  });

  it("binds a named parameter by its exact name, and rejects a prefix of another", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    const stmt = await db.prepare("SELECT :idx AS v");
    expect(() => stmt.bindParam(":id", 1)).toThrow("no such bind parameter");
    await stmt.bindParam(":idx", 2);
    expect(await stmt.step()).toEqual([2]);
    await stmt.close();
  });

  it("binds unsupplied placeholders as NULL, ignoring a ? inside a string literal", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.execute("SELECT '?', ?, ?")).toEqual([["?", null, null]]);
  });

  it("execute_batch2 answers sqlite3_exec's column text, and skips a comment-only tail", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.executeBatch2("SELECT 1.0, 0.1 + 0.2, 7, NULL; -- trailing")).toEqual([
      ["1.0", "0.3", "7", null],
    ]);
    expect(await db.executeBatch2("SELECT 1e20, 1.5e-5, 2.5")).toEqual([
      ["1.0e+20", "1.5e-05", "2.5"],
    ]);
  });

  it("does not restart a statement already part-way through its rows", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE r (a); INSERT INTO r VALUES (1), (2), (3);");
    const stmt = await db.prepare("SELECT a FROM r ORDER BY a");
    const rows: unknown[] = [];
    for (let row = await stmt.step(); row !== null; row = await stmt.step()) rows.push(row);
    expect(rows).toEqual([[1], [2], [3]]);
    await stmt.close();
  });

  it("rejects a named parameter that appears only inside a string literal or comment", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    const stmt = await db.prepare("SELECT ':foo', ? AS [a:baz] -- :bar");
    expect(() => stmt.bindParam(":foo", 1)).toThrow("no such bind parameter");
    expect(() => stmt.bindParam(":bar", 1)).toThrow("no such bind parameter");
    expect(() => stmt.bindParam(":baz", 1)).toThrow("no such bind parameter");
  });

  it("strict: true turns off double-quoted string literals", async () => {
    const db = new SQLite3.Database(":memory:", { engine, strict: true });
    expect(() => db.prepare('SELECT "nope"')).toThrow(SQLite3.SQLException);
    const quirky = new SQLite3.Database(":memory:", { engine });
    expect(await quirky.execute('SELECT "nope"')).toEqual([["nope"]]);
  });

  it("opens READWRITE without CREATE only on an existing file", async () => {
    const path = `${getOs().tmpdir()}/sqlite3-no-create-${Date.now()}-${Math.random()}.db`;
    paths.push(path);
    const flags = SQLite3.Constants.Open.READWRITE;
    expect(() => new SQLite3.Database(path, { engine, flags })).toThrow(SQLite3.CantOpenException);
    expect(File.isExist(path)).toBe(false);
    await new SQLite3.Database(path, { engine }).close();
    const db = new SQLite3.Database(path, { engine, flags });
    expect(await db.execute("SELECT 1")).toEqual([[1]]);
    await db.close();
  });

  it("disables quirk mode on a used handle", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE q (a); INSERT INTO q VALUES (1)");
    db._engine.disableQuirkMode();
    expect(await db.execute("SELECT a FROM q")).toEqual([[1]]);
    await expect(db.execute('SELECT "nope"')).rejects.toThrow(SQLite3.SQLException);
    await db.close();
  });

  it("raises MisuseException for READONLY | READWRITE, as sqlite3_open_v2 does", () => {
    const { Open } = SQLite3.Constants;
    expect(
      () => new SQLite3.Database(":memory:", { engine, flags: Open.READONLY | Open.READWRITE }),
    ).toThrow(SQLite3.MisuseException);
  });
});
