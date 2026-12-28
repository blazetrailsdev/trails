import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SQLite3Adapter } from "@blazetrails/activerecord/connection-adapters/sqlite3-adapter.js";
import "../test-helper.ts";

describe("SQLite3Configuration", () => {
  let dir: string;
  let holder: SQLite3Adapter;
  let waiter: SQLite3Adapter | undefined;

  const connect = (config: Record<string, unknown> = {}) =>
    new SQLite3Adapter({ adapter: "node-sqlite", database: join(dir, "busy.sqlite3"), ...config });

  const createWhileLocked = async (retries: unknown, release: boolean) => {
    waiter = connect({ retries });
    await waiter.execute("select 1");
    await holder.execute("begin immediate");
    const created = waiter.execute("create table later (id integer)");
    if (release) setTimeout(() => void holder.execute("commit"), 50);
    return await created;
  };

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "writebook-"));
    holder = connect();
    await holder.execute("create table held (id integer)");
  });

  afterEach(async () => {
    await waiter?.disconnectBang();
    await holder.disconnectBang();
    await rm(dir, { recursive: true });
  });

  it("waits for a lock while it has retries left", async () => {
    await expect(createWhileLocked("1000", true)).resolves.toBeDefined();
  });

  it("raises once its retries are spent", async () => {
    await expect(createWhileLocked(2, false)).rejects.toThrow(/locked|busy/i);
  });
});
