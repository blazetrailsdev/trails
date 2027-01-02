import { describe, it, expect, afterEach, vi } from "vitest";
import {
  getChildProcess,
  getChildProcessAsync,
} from "@blazetrails/ruby-compat/child-process-adapter";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import { SQLiteDatabaseTasks } from "../../../lib/tasks/sqlite-database-tasks.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";

describe("SQLiteDatabaseTasks structure_load input redirect", () => {
  const created: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    for (const file of created) {
      try {
        fs.unlinkSync(file);
      } catch {}
    }
    created.length = 0;
  });

  it("feeds the dump's bytes to sqlite3 verbatim", async () => {
    const database = path.join(os.tmpdir(), `trails-structure-load-${randomUUID()}.sqlite3`);
    const filename = path.join(os.tmpdir(), `trails-structure-load-${randomUUID()}.sql`);
    created.push(database, filename);

    fs.writeFileSync(
      filename,
      Buffer.concat([
        Buffer.from("CREATE TABLE t (a);\nINSERT INTO t VALUES ('"),
        Buffer.from([0xff]),
        Buffer.from("');\n"),
      ]),
    );

    const configuration = new HashConfig("development", "primary", {
      adapter: "sqlite3",
      database,
    });
    await new SQLiteDatabaseTasks(configuration, "/rails/root").structureLoad(filename, null);

    const result = getChildProcess().spawnSync("sqlite3", [database, "SELECT hex(a) FROM t;"]);
    expect(result.stdout.trim()).toBe("FF");
  });

  it("runs the command line Rails does", async () => {
    const database = path.join(os.tmpdir(), `trails-structure-load-${randomUUID()}.sqlite3`);
    const filename = path.join(os.tmpdir(), `trails-structure-load-${randomUUID()}.sql`);
    created.push(database, filename);
    fs.writeFileSync(filename, "");
    const tasks = new SQLiteDatabaseTasks(
      new HashConfig("development", "primary", { adapter: "sqlite3", database }),
      "/rails/root",
    );
    const capture3 = vi.spyOn(await getChildProcessAsync(), "capture3");

    await tasks.structureLoad(filename, []);
    await tasks.structureLoad(filename, ["--bail", "--batch"]);
    await tasks.structureLoad(filename, null);

    expect(capture3.mock.calls.map(([command]) => command)).toEqual([
      `sqlite3  ${database} < "${filename}"`,
      `sqlite3 --bail --batch ${database} < "${filename}"`,
      `sqlite3  ${database} < "${filename}"`,
    ]);
  });
});
