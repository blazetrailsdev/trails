import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Base, Migration } from "../../../../lib/index.js";
import { CommandRecorder } from "../../../../lib/migration/command-recorder.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { describeIfPg, type PostgreSQLAdapter } from "./test-helper.js";

fixtures({}, { useTransactionalTests: false });

describeIfPg("Migration methods that only PostgreSQL answers (trails)", () => {
  let connection: PostgreSQLAdapter;
  let announced: string[];

  beforeEach(async () => {
    connection = (await Base.leaseConnection()) as PostgreSQLAdapter;
    announced = [];
    vi.spyOn(Migration.prototype, "say").mockImplementation((message, subitem) => {
      if (!subitem) announced.push(message);
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await connection.execute("DROP TYPE IF EXISTS forwarded_status");
    await connection.execute("DROP SCHEMA IF EXISTS forwarded_a, forwarded_b");
  });

  it("addEnumValue and renameSchema run and are announced", async () => {
    class Forward extends Migration.get(8.1) {
      static {
        this.disableDdlTransactionBang();
      }
      async up(): Promise<void> {
        await this.addEnumValue("forwarded_status", "done", { after: "new", ifNotExists: true });
        await this.renameSchema("forwarded_a", "forwarded_b");
      }
    }
    await connection.createEnum("forwarded_status", ["new", "old"]);
    await connection.createSchema("forwarded_a");
    await new Forward().execMigration(connection, "up");
    expect(await connection.enumTypes()).toContainEqual([
      "forwarded_status",
      ["new", "done", "old"],
    ]);
    expect(await connection.schemaExists("forwarded_b")).toBe(true);
    expect(announced).toEqual([
      expect.stringContaining('addEnumValue("forwarded_status"'),
      expect.stringContaining('renameSchema("forwarded_a", "forwarded_b")'),
    ]);
  });

  it("addExclusionConstraint is reversed on the way down, and removed by name", async () => {
    const options = { using: "btree", name: "forwarded_exclusion" };
    class Exclude extends Migration.get(8.1) {
      async change(): Promise<void> {
        await this.addExclusionConstraint("accounts", "firm_id WITH =", options);
      }
    }
    class Remove extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.removeExclusionConstraint("accounts", undefined, { name: options.name });
      }
    }
    const names = async () =>
      (await connection.exclusionConstraints("accounts")).map((constraint) => constraint.name);
    await connection.execute("DELETE FROM accounts");
    await new Exclude().execMigration(connection, "up");
    expect(await names()).toEqual([options.name]);
    await new Exclude().execMigration(connection, "down");
    expect(await names()).toEqual([]);
    await new Exclude().execMigration(connection, "up");
    await new Remove().execMigration(connection, "up");
    expect(await names()).toEqual([]);
  });

  it("beginDbTransaction and commitDbTransaction reach the connection", async () => {
    const seen: unknown[] = [];
    class Commit extends Migration.get(8.1) {
      async up(): Promise<void> {
        await this.beginDbTransaction();
        seen.push(await connection.selectValue("SELECT now() = statement_timestamp()"));
        seen.push(await connection.selectValue("SELECT now() = statement_timestamp()"));
        await this.commitDbTransaction();
      }
    }
    await new Commit().execMigration(connection, "up");
    expect(seen.at(-1)).toBe(false);
    expect(announced).toContain("beginDbTransaction(nil)");
    expect(announced).toContain("commitDbTransaction(nil)");
  });

  it("a command recorder passes on a method it does not record", async () => {
    const recorder = new CommandRecorder(connection);
    expect(recorder.methodMissing("adapterName")).toBe(connection.adapterName);
    expect(() => recorder.methodMissing("noSuchMethod")).toThrow(/undefined method 'noSuchMethod'/);
  });

  it("a migration's version can be set", () => {
    const migration = new Migration();
    migration.version = 5;
    expect(migration.version).toBe(5);
  });
});
