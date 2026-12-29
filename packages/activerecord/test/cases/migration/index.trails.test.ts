import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Migration } from "../../../lib/index.js";
import { ambientConnection } from "../../support/rocket-tables.js";

describe("removeIndex takes the options of addIndex", () => {
  const tableName = "testings";
  const uniqueness = async () =>
    (await (await ambientConnection()).indexes(tableName)).map((i) => i.unique);

  beforeEach(async () => {
    const connection = await ambientConnection();
    await connection.createTable(tableName, { force: true }, (t) => {
      t.column("foo", "string", { limit: 100 });
    });
  });

  afterEach(async () => {
    await (await ambientConnection()).dropTable(tableName, { ifExists: true });
  });

  it("drops the index named by its column", async () => {
    const connection = await ambientConnection();
    await connection.addIndex(tableName, "foo", { unique: true });
    await connection.removeIndex(tableName, { column: "foo", unique: true });
    expect(await uniqueness()).toEqual([]);
  });

  it("does not match an index of another uniqueness with ifExists", async () => {
    const connection = await ambientConnection();
    await connection.addIndex(tableName, "foo");
    await connection.removeIndex(tableName, { column: "foo", unique: true, ifExists: true });
    expect(await uniqueness()).toEqual([false]);
    await connection.removeIndex(tableName, "foo", { unique: false, ifExists: true });
    expect(await uniqueness()).toEqual([]);
  });

  it("recreates a unique index when the migration is rolled back", async () => {
    const connection = await ambientConnection();
    await connection.addIndex(tableName, "foo", { unique: true });
    const migration = new (class extends Migration.Current {
      async change(): Promise<void> {
        await this.removeIndex(tableName, "foo", { unique: true });
      }
    })();
    await migration.suppressMessages(() => migration.migrate("up"));
    expect(await uniqueness()).toEqual([]);
    await migration.suppressMessages(() => migration.migrate("down"));
    expect(await uniqueness()).toEqual([true]);
  });
});
