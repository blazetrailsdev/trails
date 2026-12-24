import { afterEach, describe, expect, it } from "vitest";
import { Base, MigrationContext, Schema } from "@blazetrails/activerecord";
import { block as rbBlock } from "@blazetrails/ruby-compat/hash";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import {
  StrongMigrations,
  TestMigration,
  adapter,
  assertRaises,
  assertUnsafe,
  captureStatements,
  execute,
  isPostgresql,
  isSqlite,
  migrate,
  schemaMigration,
  withOption,
  type MigrationClass,
} from "./test-helper.js";

const { Checker, UnsafeMigration } = StrongMigrations;

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

async function seen(migration: MigrationClass): Promise<[method: string, args: unknown[]][]> {
  const calls: [string, unknown[]][] = [];
  const { checks } = StrongMigrations;
  StrongMigrations.checks = [(method, args) => void calls.push([method, [...args]])];
  try {
    await migrate(migration);
  } finally {
    StrongMigrations.checks = checks;
  }
  return calls;
}

describe("safetyAssured", () => {
  afterEach(() => {
    setEnv("SAFETY_ASSURED", undefined);
  });

  it("covers its own block only when blocks overlap", async () => {
    let unassured: unknown;
    const inside: boolean[] = [];
    class Overlapping extends TestMigration {
      async change(): Promise<void> {
        const block = async () => {
          await tick();
          await tick();
          inside.push(Checker.safe);
        };
        const first = this.safetyAssured(block);
        const second = this.safetyAssured(async () => {
          await tick();
          await block();
        });
        await tick();
        unassured = await this.execute("SELECT 1").catch((e: unknown) => e);
        await Promise.all([first, second]);
      }
    }
    await migrate(Overlapping);
    expect(unassured).toBeInstanceOf(UnsafeMigration);
    expect(inside).toEqual([true, true]);
    expect(Checker.safe).toBe(false);
  });

  it("nests, returns the block's value, and is off again after an error", async () => {
    let value: unknown;
    let inner: boolean | undefined;
    class Nested extends TestMigration {
      async change(): Promise<void> {
        value = await this.safetyAssured(async () => {
          await this.safetyAssured(async () => {});
          inner = Checker.safe;
          return 5;
        });
        await this.safetyAssured(async () => {
          throw new TypeError("boom");
        });
      }
    }
    await assertRaises(TypeError, () => migrate(Nested));
    expect([value, inner, Checker.safe]).toEqual([5, true, false]);
  });

  it("is on for a whole run with SAFETY_ASSURED=1", async () => {
    class Execute extends TestMigration {
      async change(): Promise<void> {
        await this.execute("SELECT 1");
      }
    }
    await assertUnsafe(Execute);
    setEnv("SAFETY_ASSURED", "1");
    await migrate(Execute);
  });
});

describe("a custom check", () => {
  it("can be async", async () => {
    class AddNickname extends TestMigration {
      async change(): Promise<void> {
        await this.addColumn("users", "nickname", "string");
      }
    }
    StrongMigrations.addCheck(async function (method, args) {
      await tick();
      if (method === "addColumn" && args[1] === "nickname") this.stopBang("No nicknames");
    });
    try {
      await assertUnsafe(AddNickname, /=== Custom check #strong_migrations ===\n\nNo nicknames/);
      expect(await (await Base.leaseConnection()).columnExists("users", "nickname")).toBe(false);
    } finally {
      StrongMigrations.checks.pop();
    }
  });
});

describe("the migration hook", () => {
  afterEach(async () => {
    await (await Base.leaseConnection()).dropTable("new_users", { ifExists: true });
  });

  it("sees a statement inside reversible, transaction and revert", async () => {
    class Wrapped extends TestMigration {
      async up(): Promise<void> {
        await this.reversible(async (dir) => {
          await dir.up(async () => this.tableExists("one"));
        });
        await this.transaction(async () => {
          await this.tableExists("two");
        });
        await (await Base.leaseConnection()).tableExists("not seen");
      }
    }
    const names = (await seen(Wrapped))
      .filter(([method]) => method === "tableExists")
      .map(([, args]) => args[0]);
    expect(names).toEqual(["one", "two"]);
  });

  it("does not pass a block as an argument", async () => {
    class CreateNewUsers extends TestMigration {
      async change(): Promise<void> {
        await this.createTable("new_users", (t) => {
          t.datetime("seen_at");
        });
      }
    }
    expect(await seen(CreateNewUsers)).toEqual([["createTable", ["new_users"]]]);
  });

  it.skipIf(isSqlite())("passes a function default as an argument", async () => {
    class DefaultNow extends TestMigration {
      async change(): Promise<void> {
        await this.createTable("new_users", (t) => {
          t.datetime("seen_at");
        });
        await this.changeColumnDefault("new_users", "seen_at", () =>
          isPostgresql() ? "now()" : "(now())",
        );
      }
    }
    const [, change] = await seen(DefaultNow);
    expect(change).toEqual(["changeColumnDefault", ["new_users", "seen_at", expect.any(Function)]]);
  });

  it("does not check a schema file", async () => {
    const define = async (schema: Schema) => {
      await schema.createTable("new_users", { force: true }, (t) => {
        t.string("name");
      });
      await schema.execute("SELECT 1");
    };
    await Schema.define({}, define);
    await Schema.get(8.1).define({}, define);
    expect(await (await Base.leaseConnection()).tableExists("new_users")).toBe(true);
  });

  it("does not check a reverted statement, but does check one after it", async () => {
    class Reverted extends TestMigration {
      async up(): Promise<void> {
        await this.revert(
          rbBlock(async () => {
            await this.createTable("new_users", { force: true });
          }),
        );
        await this.execute("SELECT 1");
      }
    }
    await (await Base.leaseConnection()).createTable("new_users");
    await assertUnsafe(Reverted, /execute call/);
  });
});

describe.runIf(isPostgresql())("a transaction the package committed", () => {
  afterEach(async () => {
    StrongMigrations.safeByDefault = false;
    await execute("DROP INDEX IF EXISTS index_users_on_name, index_users_on_city");
    await execute("ALTER TABLE users DROP COLUMN IF EXISTS nickname");
  });

  it("keeps earlier statements and records no version when a later one fails", async () => {
    class FailsLate extends TestMigration {
      async up(): Promise<void> {
        await this.addIndex("users", "name");
        await this.addIndex("users", "city");
        throw new TypeError("late");
      }
    }
    class Normal extends TestMigration {
      async up(): Promise<void> {
        await this.addColumn("users", "nickname", "string");
      }
    }
    StrongMigrations.safeByDefault = true;
    await assertRaises(TypeError, () => migrate(FailsLate));
    const connection = await Base.leaseConnection();
    expect(connection.openTransactions()).toBe(0);
    expect(await connection.indexExists("users", "name")).toBe(true);
    expect(await schemaMigration().versions()).toEqual([]);
    await migrate(Normal);
    expect(connection.openTransactions()).toBe(0);
    expect(await schemaMigration().versions()).toEqual(["123"]);
    expect(await connection.columnExists("users", "nickname")).toBe(true);
  });

  it("backfills in batches, outside a transaction", async () => {
    class SetCity extends TestMigration {
      async up(): Promise<void> {
        await this.changeColumnNull("users", "city", false, "Oslo");
      }
    }
    await execute("INSERT INTO users (name) SELECT 'n' FROM generate_series(1, 20001)");
    try {
      StrongMigrations.safeByDefault = true;
      const statements = await captureStatements(() => migrate(SetCity));
      const updates = statements.filter((sql) => /^UPDATE "users"/.test(sql));
      expect(updates).toHaveLength(3);
      const between = statements.slice(
        statements.lastIndexOf("COMMIT", statements.indexOf(updates[0])),
        statements.indexOf(updates[2]),
      );
      expect(between[0]).toBe("COMMIT");
      expect(between).not.toContain("BEGIN");
      const connection = await Base.leaseConnection();
      expect(await connection.selectValue("SELECT count(*) FROM users WHERE city = 'Oslo'")).toBe(
        20001,
      );
    } finally {
      await execute("TRUNCATE users");
      await execute("ALTER TABLE users ALTER COLUMN city DROP NOT NULL");
    }
  });

  it("never removes a valid index of the same name", async () => {
    await execute("CREATE INDEX index_users_on_name ON users (name)");
    class AddAgain extends TestMigration {
      static {
        this.disableDdlTransactionBang();
      }
      async up(): Promise<void> {
        await this.addIndex("users", "name", { algorithm: "concurrently" });
      }
    }
    await withOption("removeInvalidIndexes", true, async () => {
      const statements = await captureStatements(async () => {
        await expect(migrate(AddAgain)).rejects.toThrow(/already exists/);
      });
      expect(statements.filter((sql) => /DROP INDEX/.test(sql))).toEqual([]);
    });
  });
});

describe("the checker", () => {
  it("can be read before the migration runs", () => {
    class Unrun extends TestMigration {}
    const migration = new Unrun();
    const checker = migration.strongMigrationsChecker();
    expect(checker).toBeInstanceOf(Checker);
    expect(migration.strongMigrationsChecker()).toBe(checker);
    expect(checker.isVersionSafe()).toBe(false);
  });

  it.runIf(isSqlite())("warns once on SQLite and still runs a custom check", async () => {
    const lines: string[] = [];
    const { write } = process.stderr;
    process.stderr.write = (line: string) => lines.push(line) > 0;
    class Forbidden extends TestMigration {
      async up(): Promise<void> {
        await this.tableExists("users");
        await this.addColumn("users", "forbidden", "string");
      }
    }
    try {
      await assertUnsafe(Forbidden, "Cannot add forbidden column");
    } finally {
      process.stderr.write = write;
    }
    expect(adapter).toBe("sqlite3");
    expect(lines.join("").match(/Unsupported adapter: SQLite/g)).toHaveLength(1);
    expect(lines.join("")).toContain('StrongMigrations.skipDatabase("primary")');
  });

  it("is prepended to the migration context as well", () => {
    expect(MigrationContext.prototype).toHaveProperty("strongMigrationsProcessException");
  });
});
