import { expect, it, vi } from "vitest";
import { SQLite3Adapter } from "../../../lib/connection-adapters/sqlite3-adapter.js";
import { newSqlitePool } from "../../support/pooled-sqlite-adapter.js";

it("a cold databaseVersion configures the connection it opened, and a failed version query does not reconnect", async () => {
  const seen: boolean[] = [];
  const getDatabaseVersion = SQLite3Adapter.prototype.getDatabaseVersion;
  const version = vi
    .spyOn(SQLite3Adapter.prototype, "getDatabaseVersion")
    .mockImplementation(function (this: SQLite3Adapter) {
      seen.push(this._rawConnection !== null);
      return getDatabaseVersion.call(this);
    });
  const connect = vi.spyOn(SQLite3Adapter, "newClient");
  const pool = newSqlitePool();
  const failingPool = newSqlitePool();
  try {
    const adapter = pool.newConnection() as SQLite3Adapter;
    await adapter.databaseVersion;
    expect(seen).toEqual([false, true]);
    expect(connect).toHaveBeenCalledTimes(1);

    const failing = failingPool.newConnection() as SQLite3Adapter;
    seen.length = 0;
    vi.spyOn(failing, "performQuery").mockRejectedValue(new Error("disk I/O error"));
    await expect(Promise.resolve(failing.databaseVersion)).rejects.toThrow(/disk I\/O error/);
    expect(seen).toEqual([false, true]);
    expect(connect).toHaveBeenCalledTimes(2);
  } finally {
    version.mockRestore();
    connect.mockRestore();
    await pool.disconnectBang();
    await failingPool.disconnectBang();
  }
});
