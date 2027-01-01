import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runtime } from "@blazetrails/ruby-compat";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EngineOpenV2 } from "../lib/database.js";
import { SQLite3 } from "../lib/index.js";

const engines = {
  "better-sqlite3": () => import("../lib/engine/better-sqlite3.js"),
  "node-sqlite": () => import("../lib/engine/node-sqlite.js"),
  libsql: () => import("../lib/engine/libsql.js"),
  "bun-sqlite": () => import("../lib/engine/bun-sqlite.js"),
} satisfies Record<string, () => Promise<{ engine: EngineOpenV2 }>>;

describe("the change counters of a database another process holds exclusively", () => {
  let dir: string;
  let holder: ChildProcess;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "change-counter-"));
    holder = spawn(process.execPath, [
      "-e",
      `const { DatabaseSync } = require("node:sqlite");
       const db = new DatabaseSync(${JSON.stringify(join(dir, "db.sqlite3"))});
       db.exec("CREATE TABLE t (a); BEGIN EXCLUSIVE");
       console.log("held");
       setInterval(() => db, 1000);`,
    ]);
    await once(holder.stdout!, "data");
  });

  afterAll(async () => {
    holder.kill("SIGKILL");
    await once(holder, "exit");
    rmSync(dir, { recursive: true });
  });

  for (const [name, load] of Object.entries(engines)) {
    it.skipIf((name === "bun-sqlite") !== (runtime() === "bun"))(
      `answer 0 over ${name}, and a query raises BusyException itself`,
      async () => {
        const { engine } = await load();
        const db = new SQLite3.Database(join(dir, "db.sqlite3"), { engine });

        expect(await db.totalChanges()).toBe(0);
        expect(await db.changes()).toBe(0);
        await expect(db.execute("SELECT * FROM t")).rejects.toBeInstanceOf(SQLite3.BusyException);
        await db.close();
      },
    );
  }
});
