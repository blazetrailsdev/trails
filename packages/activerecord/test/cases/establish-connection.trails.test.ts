import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Base } from "../../lib/base.js";
import { PostgreSQLAdapter } from "../../lib/connection-adapters/postgresql-adapter.js";
import { SQLite3Adapter } from "../../lib/connection-adapters/sqlite3-adapter.js";
import { Mysql2Adapter } from "../../lib/connection-adapters/mysql2-adapter.js";
import { ConnectionHandler } from "../../lib/connection-adapters/abstract/connection-handler.js";
import { join } from "path";
import { tmpdir } from "os";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { __INTERNAL_resetProcessAdapter_TEST_ONLY } from "@blazetrails/ruby-compat/process-adapter";
import { fixtures } from "../support/use-fixtures.js";

let originalHandler: ConnectionHandler | undefined;

function resetConnection() {
  originalHandler = IsolatedExecutionState.get<ConnectionHandler>(
    "active_record_connection_handler",
  );
  Base.connectionHandler = new ConnectionHandler();
}

async function restoreConnection() {
  await Base.connectionHandler.clearAllConnectionsBang();
  if (originalHandler) Base.connectionHandler = originalHandler;
  else IsolatedExecutionState.delete("active_record_connection_handler");
}

describe("Base.establishConnection", () => {
  fixtures({}, { useTransactionalTests: false });
  beforeEach(() => resetConnection());
  afterEach(() => restoreConnection());

  it("creates a PostgresAdapter from a postgres:// URL", async () => {
    await Base.establishConnection("postgres://localhost:5432/testdb");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(pool).toBeDefined();
    expect(await pool!.checkout()).toBeInstanceOf(PostgreSQLAdapter);
  });

  it("creates a PostgresAdapter from a postgresql:// URL", async () => {
    await Base.establishConnection("postgresql://localhost:5432/testdb");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(PostgreSQLAdapter);
  });

  it("creates a MysqlAdapter from a mysql:// URL", async () => {
    await Base.establishConnection("mysql://localhost:3306/testdb");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(Mysql2Adapter);
  });

  it("creates a SqliteAdapter from a :memory: URL", async () => {
    await Base.establishConnection("sqlite3::memory:");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(SQLite3Adapter);
  });

  it("creates a SqliteAdapter from a .sqlite3 file path", async () => {
    await Base.establishConnection(`sqlite3:${join(tmpdir(), "test.sqlite3")}`);
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(SQLite3Adapter);
  });

  it("accepts a config object with adapter name", async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(SQLite3Adapter);
  });

  it("connects and queries with no host process and no process adapter", async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    await (await Base.leaseConnection()).selectValue("SELECT 1");
    await Base.connectionHandler.clearAllConnectionsBang();
    Base.connectionHandler = new ConnectionHandler();
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
    await new Promise((resolve) => setImmediate(resolve));
    vi.stubGlobal("process", undefined);
    try {
      await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
      expect(await (await Base.leaseConnection()).selectValue("SELECT 40 + 2")).toBe(42);
    } finally {
      vi.unstubAllGlobals();
      __INTERNAL_resetProcessAdapter_TEST_ONLY();
    }
  });

  it("throws for an unrecognized URL scheme", async () => {
    await expect(Base.establishConnection("ftp://localhost/db")).rejects.toThrow(
      /nonexistent 'ftp' adapter/,
    );
  });

  it("throws for an unknown adapter name", async () => {
    await expect(
      Base.establishConnection({ adapter: "oracle", url: "oracle://localhost" }),
    ).rejects.toThrow(/nonexistent 'oracle' adapter/);
  });

  it("registers the pool with the ConnectionHandler", async () => {
    await Base.establishConnection("sqlite3::memory:");
    expect(Base.connectionHandler.connectionPools.length).toBe(1);
  });

  it("accepts sqlite3 as an adapter name alias", async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(SQLite3Adapter);
  });

  it("accepts a postgres:// URL", async () => {
    await Base.establishConnection("postgres://localhost/db");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(PostgreSQLAdapter);
  });

  it("accepts mysql2 as an adapter name alias", async () => {
    await Base.establishConnection({ adapter: "mysql2", url: "mysql://localhost/db" });
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(Mysql2Adapter);
  });

  it("parses sqlite:// URLs into file paths", async () => {
    await Base.establishConnection("sqlite3:///tmp/test.sqlite3");
    const pool = Base.connectionHandler.retrieveConnectionPool("ActiveRecord::Base");
    expect(await pool!.checkout()).toBeInstanceOf(SQLite3Adapter);
  });
});

describe("Base.adapter without establishConnection", () => {
  fixtures({}, { useTransactionalTests: false });
  beforeEach(() => resetConnection());
  afterEach(() => restoreConnection());

  it("throws when no connection is established", async () => {
    delete process.env.DATABASE_URL;
    await expect(Base.connection).rejects.toThrow(/No database connection defined/);
  });
});
