import { describe, it, expect, afterEach, vi } from "vitest";
import { SQLite3Adapter } from "../../../lib/connection-adapters/sqlite3-adapter.js";
import { SQLite3 } from "@blazetrails/sqlite3";

describe("SQLite3Adapter timeout config coercion", () => {
  let adapter: SQLite3Adapter | undefined;

  afterEach(async () => {
    await adapter?.disconnectBang();
    adapter = undefined;
    vi.restoreAllMocks();
  });

  it("casts a string timeout to an integer", async () => {
    adapter = new SQLite3Adapter({ database: ":memory:", timeout: "5000" });
    const set = vi.spyOn(SQLite3.Database.prototype, "setBusyHandlerTimeout");
    await adapter.connectBang();
    expect(set).toHaveBeenCalledWith(5000);
  });

  it("raises TypeError when the timeout does not cast to an integer", async () => {
    adapter = new SQLite3Adapter({ database: ":memory:", timeout: "5s" });
    await expect(adapter.connectBang()).rejects.toThrow("timeout must be integer, not 5s");
    adapter = undefined;
  });

  it("treats a false timeout as unset", async () => {
    adapter = new SQLite3Adapter({ database: ":memory:", timeout: false });
    const set = vi.spyOn(SQLite3.Database.prototype, "setBusyHandlerTimeout");
    await adapter.connectBang();
    expect(set).not.toHaveBeenCalled();
  });

  it("treats a zero timeout as set", async () => {
    adapter = new SQLite3Adapter({ database: ":memory:", timeout: 0 });
    const set = vi.spyOn(SQLite3.Database.prototype, "setBusyHandlerTimeout");
    await adapter.connectBang();
    expect(set).toHaveBeenCalledWith(0);
  });
});
