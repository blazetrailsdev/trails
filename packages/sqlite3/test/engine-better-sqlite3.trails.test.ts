import { afterEach, describe, expect, it, vi } from "vitest";
import BetterSqlite3 from "better-sqlite3";
import { File, getOs } from "@blazetrails/ruby-compat";
import { SQLite3 } from "../lib/index.js";
import { engine } from "../lib/engine/better-sqlite3.js";

describe("SQLite3::Database over the better-sqlite3 engine", () => {
  const paths: string[] = [];
  afterEach(() => {
    for (const p of paths.splice(0)) if (File.isExist(p)) File.delete(p);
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

  it("reads the driver's column list once for a statement's metadata", async () => {
    const raw = new BetterSqlite3(":memory:");
    const columns = vi.spyOn(Object.getPrototypeOf(raw.prepare("SELECT 1")), "columns");
    const db = new SQLite3.Database(":memory:", { engine });
    try {
      await db.executeBatch2("CREATE TABLE t (a INTEGER, b TEXT, c REAL)");
      const stmt = await db.prepare("SELECT a, b, c FROM t");
      columns.mockClear();
      expect(stmt.columns()).toEqual(["a", "b", "c"]);
      expect(stmt.types()).toEqual(["integer", "text", "real"]);
      expect(columns).toHaveBeenCalledTimes(1);
      await stmt.close();
    } finally {
      columns.mockRestore();
      await db.close();
      raw.close();
    }
  });

  const open = (name: string) => {
    const path =
      name === ":memory:"
        ? name
        : `${getOs().tmpdir()}/engine-pool-${name}-${Date.now()}-${Math.random()}.sqlite3`;
    if (path !== name) paths.push(path, `${path}-wal`, `${path}-shm`);
    return [new SQLite3.Database(path, { engine }), path] as const;
  };
  const query = async (db: InstanceType<typeof SQLite3.Database>, sql: string) => {
    const stmt = await db.prepare(sql);
    await stmt.columnCount();
    const rows = await stmt.toA();
    const columns = await stmt.columns();
    await stmt.close();
    return [columns, ...rows];
  };

  it("reuses a closed statement read through execute, execute2 and getFirstRow", async () => {
    const raw = new BetterSqlite3(":memory:");
    for (const read of ["execute", "execute2", "getFirstRow"] as const) {
      const [db] = open(":memory:");
      await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
      for (let i = 0; i < 4; i++) await db[read]("SELECT a FROM t");
      const prepare = vi.spyOn(Object.getPrototypeOf(raw), "prepare");
      try {
        await db[read]("SELECT a FROM t");
        expect(prepare).not.toHaveBeenCalled();
      } finally {
        prepare.mockRestore();
        await db.close();
      }
    }
    raw.close();
  });

  it("reuses a computed read closed after its first row", async () => {
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const raw = new BetterSqlite3(":memory:");
    const prepare = vi.spyOn(Object.getPrototypeOf(raw), "prepare");
    try {
      for (let i = 0; i < 8; i++) {
        expect(await db.getFirstValue("SELECT count(*) FROM t")).toBe(1);
      }
      expect(prepare).toHaveBeenCalledTimes(1);
    } finally {
      prepare.mockRestore();
      raw.close();
      await db.close();
    }
  });

  it("raises with the SQL once a pooled statement no longer compiles", async () => {
    const [db, path] = open("stale");
    const other = new SQLite3.Database(path, { engine });
    await db.executeBatch2("CREATE TABLE t (a)");
    const sql = "SELECT max(a) FROM t";
    for (let i = 0; i < 4; i++) await query(db, sql);
    await other.execute("ALTER TABLE t RENAME COLUMN a TO z");
    await expect(db.execute(sql)).rejects.toThrow("no such column: a");
    for (let i = 0; i < 3; i++) await expect(db.execute(sql)).rejects.toMatchObject({ sql });
    await other.close();
    await db.close();
  });

  it("reads current column names after another connection changes the schema", async () => {
    const [db, path] = open("schema");
    const other = new SQLite3.Database(path, { engine });
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    for (let i = 0; i < 4; i++) expect(await query(db, "SELECT * FROM t")).toEqual([["a"], [1]]);
    await other.execute("ALTER TABLE t ADD COLUMN b DEFAULT 2");
    for (let i = 0; i < 4; i++) {
      expect(await query(db, "SELECT * FROM t")).toEqual([
        ["a", "b"],
        [1, 2],
      ]);
    }
    await other.execute("ALTER TABLE t ADD COLUMN c DEFAULT 3");
    await db.execute("INSERT INTO t (a) VALUES (4)");
    expect(await db.execute2("SELECT * FROM t")).toContainEqual(["a", "b", "c"]);
    await other.close();
    await db.close();
  });

  it("keys hash rows by current column names after another connection changes the schema", async () => {
    const [db, path] = open("hash");
    const other = new SQLite3.Database(path, { engine });
    await db.executeBatch2("CREATE TABLE t (a, b); INSERT INTO t VALUES (1, 2)");
    db.resultsAsHash = true;
    const read = () => db.execute("SELECT * FROM t");
    for (let i = 0; i < 4; i++) expect(await read()).toEqual([{ a: 1, b: 2 }]);
    await other.execute("ALTER TABLE t RENAME COLUMN a TO z");
    for (let i = 0; i < 4; i++) expect(await read()).toEqual([{ z: 1, b: 2 }]);
    await other.execute("ALTER TABLE t ADD COLUMN c DEFAULT 3");
    for (let i = 0; i < 4; i++) expect(await read()).toEqual([{ z: 1, b: 2, c: 3 }]);
    await other.close();
    await db.close();
  });

  it("reads current column names after a schema change is rolled back", async () => {
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    await db.execute("BEGIN");
    await db.execute("ALTER TABLE t ADD COLUMN b DEFAULT 2");
    for (let i = 0; i < 4; i++) {
      expect(await db.execute2("SELECT * FROM t")).toEqual([
        ["a", "b"],
        [1, 2],
      ]);
    }
    await db.execute("ROLLBACK");
    for (let i = 0; i < 4; i++) {
      expect(await db.execute2("SELECT * FROM t")).toEqual([["a"], [1]]);
    }
    await db.close();
  });

  it("reads current column names after a failed statement rolls the transaction back", async () => {
    for (const temp of ["TEMP ", ""]) {
      const [db] = open(":memory:");
      const name = temp === "" ? "u" : "t";
      await db.executeBatch2("CREATE TABLE t (a UNIQUE); INSERT INTO t VALUES (1)");
      await db.execute("BEGIN");
      await db.execute(`CREATE ${temp}TABLE ${name} (p, q)`);
      for (let i = 0; i < 4; i++) await query(db, `SELECT * FROM ${name}`);
      await expect(db.execute("INSERT OR ROLLBACK INTO main.t VALUES (1)")).rejects.toThrow();
      if (temp === "") {
        expect(() => db.prepare("SELECT * FROM u")).toThrow(SQLite3.SQLException);
      } else {
        expect(await db.execute2("SELECT * FROM t")).toEqual([["a"], [1]]);
      }
      await db.close();
    }
  });

  it("reads current column names after the schema changes between a read and its check", async () => {
    const [db, path] = open("race");
    const other = new BetterSqlite3(path);
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const sql = "SELECT * FROM t";
    for (let i = 0; i < 4; i++) await query(db, sql);
    const proto = Object.getPrototypeOf(other.prepare("SELECT 1")) as BetterSqlite3.Statement;
    const get = proto.get;
    const race = vi.spyOn(proto, "get").mockImplementationOnce(function (this: typeof proto) {
      other.exec("ALTER TABLE t ADD COLUMN b DEFAULT 2");
      return get.call(this);
    });
    await query(db, sql);
    expect(race).toHaveBeenCalled();
    race.mockRestore();
    await query(db, sql);
    for (let i = 0; i < 4; i++) {
      expect(await query(db, sql)).toEqual([
        ["a", "b"],
        [1, 2],
      ]);
    }
    other.close();
    await db.close();
  });

  it("reads current column names after a batch that waited for a lock", async () => {
    const [db, path] = open("batch");
    await db.executeBatch2(
      "PRAGMA journal_mode = WAL; CREATE TABLE t (a); INSERT INTO t VALUES (1); CREATE TABLE x (a)",
    );
    const other = new SQLite3.Database(path, { engine });
    await other.executeBatch2("BEGIN IMMEDIATE");
    let release!: () => void;
    const wait = new Promise<void>((resolve) => (release = resolve));
    db.busyHandler(() => wait);
    const batch = db.executeBatch2(
      "INSERT INTO x VALUES (1); CREATE TEMP TABLE t (p, q); INSERT INTO temp.t VALUES (8, 9)",
    );
    for (let i = 0; i < 4; i++) expect(await query(db, "SELECT * FROM t")).toEqual([["a"], [1]]);
    await other.execute("COMMIT");
    release();
    await batch;
    expect(await db.execute2("SELECT * FROM t")).toEqual([
      ["p", "q"],
      [8, 9],
    ]);
    await other.close();
    await db.close();
  });

  it("reads current column names after a statement fails", async () => {
    for (const failing of ["INSERT INTO t (a) VALUES (1)", "SELECT nope FROM t"]) {
      const [db, path] = open("fails");
      const other = new SQLite3.Database(path, { engine });
      await db.executeBatch2("CREATE TABLE t (a UNIQUE); INSERT INTO t VALUES (1)");
      for (let i = 0; i < 4; i++) await query(db, "SELECT * FROM t");
      await other.execute("ALTER TABLE t ADD COLUMN b DEFAULT 2");
      await expect(db.execute(failing)).rejects.toThrow();
      expect(await db.execute2("SELECT * FROM t")).toEqual([
        ["a", "b"],
        [1, 2],
      ]);
      await other.close();
      await db.close();
    }
  });

  it("reads the current type of a view's column after another connection redefines the view", async () => {
    const [db, path] = open("view");
    const other = new SQLite3.Database(path, { engine });
    await db.executeBatch2(
      "CREATE TABLE t (a DATETIME); CREATE VIEW v AS SELECT a + 1 AS b FROM t",
    );
    const types = async () => {
      const stmt = await db.prepare("SELECT b FROM v");
      await stmt.toA();
      const list = await stmt.types();
      await stmt.close();
      return list;
    };
    for (let i = 0; i < 4; i++) expect(await types()).toEqual([null]);
    await other.executeBatch2("DROP VIEW v; CREATE VIEW v AS SELECT a AS b FROM t");
    await types();
    for (let i = 0; i < 4; i++) expect(await types()).toEqual(["datetime"]);
    await other.close();
    await db.close();
  });

  it("reads a kept statement's column list once it has run, until the schema changes", async () => {
    const [db, path] = open("kept");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const stmt = await db.prepare("SELECT * FROM t");
    const run = async () => {
      await stmt.resetBang();
      const count = await stmt.columnCount();
      return [count, ...(await stmt.toA())];
    };
    for (let i = 0; i < 4; i++) expect(await run()).toEqual([1, [1]]);
    const raw = new BetterSqlite3(":memory:");
    const columns = vi.spyOn(Object.getPrototypeOf(raw.prepare("SELECT 1")), "columns");
    try {
      for (let i = 0; i < 4; i++) expect(await run()).toEqual([1, [1]]);
      expect(columns).not.toHaveBeenCalled();
    } finally {
      columns.mockRestore();
      raw.close();
    }
    const other = new BetterSqlite3(path);
    other.exec("ALTER TABLE t ADD COLUMN b DEFAULT 2");
    other.close();
    await run();
    for (let i = 0; i < 4; i++) expect(await run()).toEqual([2, [1, 2]]);
    await stmt.close();
    await db.close();
  });

  it("reads a kept statement's current column list after the schema changes between a run and its check", async () => {
    const [db, path] = open("kept-race");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const stmt = await db.prepare("SELECT * FROM t");
    const run = async () => {
      await stmt.resetBang();
      const rows = await stmt.toA();
      return [await stmt.columnCount(), ...rows];
    };
    for (let i = 0; i < 4; i++) expect(await run()).toEqual([1, [1]]);
    const other = new BetterSqlite3(path);
    const proto = Object.getPrototypeOf(other.prepare("SELECT 1")) as BetterSqlite3.Statement;
    const get = proto.get;
    const race = vi.spyOn(proto, "get").mockImplementationOnce(function (this: typeof proto) {
      other.exec("ALTER TABLE t ADD COLUMN b DEFAULT 2");
      return get.call(this);
    });
    try {
      expect(await run()).toEqual([1, [1]]);
      expect(race).toHaveBeenCalled();
    } finally {
      race.mockRestore();
      other.close();
    }
    for (let i = 0; i < 4; i++) expect(await run()).toEqual([2, [1, 2]]);
    await stmt.close();
    await db.close();
  });

  it("reuses a read that joins an aliased computed column to a main table", async () => {
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a); CREATE TABLE u (a); INSERT INTO t VALUES (1)");
    const sql = "SELECT t.a, (SELECT count(*) FROM u WHERE u.a = t.a) AS n FROM t";
    for (let i = 0; i < 4; i++)
      expect(await query(db, sql)).toEqual([
        ["a", "n"],
        [1, 0],
      ]);
    const raw = new BetterSqlite3(":memory:");
    const prepare = vi.spyOn(Object.getPrototypeOf(raw), "prepare");
    try {
      expect(await query(db, sql)).toEqual([
        ["a", "n"],
        [1, 0],
      ]);
      expect(prepare.mock.calls.map(([text]) => text)).not.toContain(sql);
    } finally {
      prepare.mockRestore();
      raw.close();
      await db.close();
    }
  });

  it("counts a mixed read's columns while another connection holds an exclusive lock", async () => {
    const [db, path] = open("mixed-busy");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const stmt = await db.prepare("SELECT t.a, (SELECT 1) AS b FROM t");
    const other = new BetterSqlite3(path);
    try {
      other.exec("BEGIN EXCLUSIVE");
      expect(await stmt.columnCount()).toBe(2);
      other.exec("COMMIT");
      expect(await stmt.toA()).toEqual([[1, 1]]);
    } finally {
      other.close();
      await stmt.close();
      await db.close();
    }
  });

  it("reads the current type of a main view's aliased column joined to a main table", async () => {
    const [other, path] = open("mixed-main");
    await other.executeBatch2(
      "CREATE TABLE t (a); CREATE TABLE u (a DATETIME); CREATE VIEW v AS SELECT a + 1 AS b FROM u",
    );
    const db = new SQLite3.Database(path, { engine });
    const types = async () => {
      const stmt = await db.prepare("SELECT t.a, v.b FROM t JOIN v");
      await stmt.toA();
      const list = await stmt.types();
      await stmt.close();
      return list;
    };
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe(null);
    await other.executeBatch2("DROP VIEW v; CREATE VIEW v AS SELECT a AS b FROM u");
    await types();
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe("datetime");
    await db.close();
    await other.close();
  });

  it("stops reusing an aliased computed read once a database is attached", async () => {
    const [other, path] = open("mixed-late");
    await other.executeBatch2(
      "CREATE TABLE u (a DATETIME); CREATE VIEW v AS SELECT a + 1 AS b FROM u",
    );
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a)");
    const warm = "SELECT t.a, (SELECT 1) AS b FROM t";
    for (let i = 0; i < 4; i++) await query(db, warm);
    await db.execute(`ATTACH '${path}' AS aux1`);
    const types = async () => {
      const stmt = await db.prepare("SELECT t.a, v.b FROM t JOIN aux1.v v");
      await stmt.toA();
      const list = await stmt.types();
      await stmt.close();
      return list;
    };
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe(null);
    await other.executeBatch2("DROP VIEW v; CREATE VIEW v AS SELECT a AS b FROM u");
    await types();
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe("datetime");
    await db.close();
    await other.close();
  });

  it("reads the current type of an attached view's column joined to a main table", async () => {
    const [other, path] = open("mixed");
    await other.executeBatch2(
      "CREATE TABLE u (a DATETIME); CREATE VIEW v AS SELECT a + 1 AS b FROM u",
    );
    const [db] = open(":memory:");
    await db.executeBatch2(`CREATE TABLE t (a); ATTACH '${path}' AS aux1`);
    const types = async () => {
      const stmt = await db.prepare("SELECT t.a, v.b FROM t JOIN aux1.v v");
      await stmt.toA();
      const list = await stmt.types();
      await stmt.close();
      return list;
    };
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe(null);
    await other.executeBatch2("DROP VIEW v; CREATE VIEW v AS SELECT a AS b FROM u");
    await types();
    for (let i = 0; i < 4; i++) expect((await types())[1]).toBe("datetime");
    await db.close();
    await other.close();
  });

  it("reads current column names after a COMMIT that rolls back", async () => {
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    await db.execute("BEGIN");
    await db.execute("ALTER TABLE t ADD COLUMN b DEFAULT 2");
    for (let i = 0; i < 4; i++) await query(db, "SELECT * FROM t");
    const memory = new BetterSqlite3(":memory:");
    const proto = Object.getPrototypeOf(memory.prepare("SELECT 1")) as BetterSqlite3.Statement;
    const commit = await db.prepare("COMMIT");
    const run = vi.spyOn(proto, "run").mockImplementationOnce(function (this: typeof proto) {
      this.database.exec("ROLLBACK");
      throw new Error("disk full");
    });
    expect(() => commit.step()).toThrow("disk full");
    run.mockRestore();
    expect(await db.execute2("SELECT * FROM t")).toEqual([["a"], [1]]);
    await commit.close();
    memory.close();
    await db.close();
  });

  it("reads current column names after another connection changes an attached database", async () => {
    const [other, path] = open("attach");
    await other.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const [db] = open(":memory:");
    await db.execute(`ATTACH '${path}' AS aux1`);
    const sql = "SELECT * FROM aux1.t";
    for (let i = 0; i < 4; i++) expect(await query(db, sql)).toEqual([["a"], [1]]);
    await other.execute("ALTER TABLE t ADD COLUMN b DEFAULT 2");
    await query(db, sql);
    expect((await query(db, sql))[0]).toEqual(["a", "b"]);
    await db.close();
    await other.close();
  });

  it("takes no lock when it prepares a pooled statement", async () => {
    const [db, path] = open("lock");
    await db.executeBatch2("PRAGMA journal_mode = WAL; CREATE TABLE t (a)");
    const other = new SQLite3.Database(path, { engine });
    for (let i = 0; i < 4; i++) await query(db, "SELECT a FROM t");
    await db.execute("BEGIN");
    const stmt = await db.prepare("SELECT a FROM t");
    await other.execute("INSERT INTO t VALUES (1)");
    await db.execute("INSERT INTO t VALUES (2)");
    await db.execute("COMMIT");
    await stmt.close();
    expect(await db.execute("SELECT a FROM t ORDER BY a")).toEqual([[1], [2]]);
    await db.close();
    await other.close();
  });

  it("waits for the busy timeout once when a pooled statement meets a lock", async () => {
    const [db, path] = open("busy");
    await db.executeBatch2("CREATE TABLE t (a)");
    for (let i = 0; i < 4; i++) await query(db, "SELECT a FROM t");
    const holder = new SQLite3.Database(path, { engine });
    await holder.execute("BEGIN EXCLUSIVE");
    db.busyTimeout(500);
    const start = performance.now();
    await expect(query(db, "SELECT a FROM t")).rejects.toBeInstanceOf(SQLite3.BusyException);
    expect(performance.now() - start).toBeLessThan(950);
    await holder.execute("COMMIT");
    await holder.close();
    await db.close();
  });

  it("steps one row at a time", async () => {
    const [db] = open(":memory:");
    let calls = 0;
    db.createFunction("tick", 1, (fp, x) => {
      calls += 1;
      fp.result = x;
    });
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1), (2), (3)");
    expect(await db.getFirstValue("SELECT tick(a) FROM t")).toBe(1);
    expect(calls).toBe(1);
    await db.close();
  });

  it("reuses a closed statement for the next prepare of its SQL", async () => {
    const [db] = open(":memory:");
    await db.executeBatch2("CREATE TABLE t (a); INSERT INTO t VALUES (1)");
    const raw = new BetterSqlite3(":memory:");
    for (const sql of [
      "SELECT a FROM t",
      "/* app:x */ SELECT * FROM t /* y */",
      "SELECT 1 AS a FROM t",
    ]) {
      for (let i = 0; i < 3; i++) await query(db, sql);
      const prepare = vi.spyOn(Object.getPrototypeOf(raw), "prepare");
      try {
        expect(await query(db, sql)).toEqual([["a"], [1]]);
        expect(prepare).not.toHaveBeenCalled();
      } finally {
        prepare.mockRestore();
      }
    }
    raw.close();
    await db.close();
  });

  it("awaits a busy handler that answers a promise, so the lock holder can commit", async () => {
    const path = `${getOs().tmpdir()}/engine-busy-promise-${Date.now()}-${Math.random()}.sqlite3`;
    paths.push(path);
    const holder = new SQLite3.Database(path, { engine });
    await holder.executeBatch2("CREATE TABLE t (a); BEGIN EXCLUSIVE; INSERT INTO t VALUES (1)");
    const waiter = new SQLite3.Database(path, { engine });
    waiter.setBusyHandlerTimeout(1000);
    const commit = new Promise((resolve) => setTimeout(resolve, 20)).then(() =>
      holder.executeBatch2("COMMIT"),
    );
    expect(await waiter.execute("SELECT a FROM t")).toEqual([[1]]);
    await commit;
    await waiter.close();
    await holder.close();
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

  it("binds ?NNN placeholders by index, reading an unsupplied one as NULL", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    const stmt = await db.prepare("SELECT ?2, ?, ?5");
    await stmt.bindParam(2, "b");
    await stmt.bindParam(3, "c");
    expect(await stmt.step()).toEqual(["b", "c", null]);
    await stmt.close();
    expect(await db.execute("SELECT ?2, ?1", ["a", "b"])).toEqual([["b", "a"]]);
  });

  it("numbers a bare ? after a ?NNN as SQLite does", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.execute("SELECT ?2, ?", ["a", "b", "c"])).toEqual([["b", "c"]]);
    expect(await db.execute("SELECT ?, ?1", ["a"])).toEqual([["a", "a"]]);
  });

  it("binds a zero-padded ?NNN placeholder by its index", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    expect(await db.execute("SELECT ?01", ["a"])).toEqual([["a"]]);
  });

  it("rejects a double-quoted string under strict, as the gem's disable_quirk_mode does", async () => {
    const db = new SQLite3.Database(":memory:", { engine, strict: true });
    await expect(db.execute('SELECT "nope"')).rejects.toThrow(SQLite3.SQLException);
    await db.close();
  });

  it("counts the rows of a partly read INSERT RETURNING once it is reset", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE t (a INTEGER)");
    const stmt = await db.prepare("INSERT INTO t VALUES (1), (2) RETURNING a");
    expect(await stmt.step()).toEqual([1]);
    expect(await db.totalChanges()).toBe(0);
    await stmt.resetBang();
    expect(await db.totalChanges()).toBe(2);
    await stmt.close();
    await db.close();
  });

  it("counts the rows of a partly read INSERT RETURNING once it is closed", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE t (a INTEGER)");
    const stmt = await db.prepare("INSERT INTO t VALUES (1), (2) RETURNING a");
    expect(await stmt.step()).toEqual([1]);
    expect(await db.totalChanges()).toBe(0);
    await stmt.close();
    expect(await db.totalChanges()).toBe(2);
    await db.close();
  });

  it("raises from totalChanges on a closed database that read it before closing", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
    expect(await db.totalChanges()).toBe(1);
    await db.close();
    expect(() => db.totalChanges()).toThrow("The database connection is not open");
  });

  it("raises from totalChanges once the last statement of a closed database is closed", async () => {
    const db = new SQLite3.Database(":memory:", { engine });
    await db.executeBatch2("CREATE TABLE t (a INTEGER); INSERT INTO t VALUES (1)");
    const stmt = await db.prepare("SELECT a FROM t");
    await db.close();
    expect(await db.totalChanges()).toBe(1);
    await stmt.close();
    expect(() => db.totalChanges()).toThrow("The database connection is not open");
  });
});
