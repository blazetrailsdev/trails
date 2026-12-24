import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { minutes } from "@blazetrails/activesupport";
import {
  StrongMigrations,
  TestMigration,
  assertUnsafe,
  execute,
  isMariadb,
  isMysql,
  isPostgresql,
  isSqlite,
  isTransactionTimeout,
  migrate,
  outsideDeveloperEnv,
  withOption,
} from "./test-helper.js";
import { WrappedConnection } from "../lib/schema-dumper.js";

const { MariaDBAdapter, MySQLAdapter, PostgreSQLAdapter } = StrongMigrations.Adapters;

class Unrun extends TestMigration {}

const checker = () => new StrongMigrations.Checker(new Unrun());

async function value(sql: string): Promise<unknown> {
  const row = (await (await Base.leaseConnection()).selectAll(sql)).first()!;
  return Object.values(row).at(-1);
}

describe.runIf(isPostgresql())("Adapters::PostgreSQLAdapter", () => {
  beforeAll(() => execute("CREATE TABLE sample_parts (id int, name text) PARTITION BY LIST (id)"));

  afterAll(() => execute("DROP TABLE sample_parts"));

  afterEach(() => execute("RESET ALL"));

  it("reads the server's version", async () => {
    const version = await new PostgreSQLAdapter(checker()).serverVersion();
    expect(await value("SHOW server_version")).toMatch(new RegExp(`^${version}\\b`));
  });

  it.for([
    [30, "30s"],
    [0.0151, "16ms"],
    ["2min", "2min"],
    [minutes(5), "5min"],
  ] as const)("sets timeouts from %s", async ([timeout, shown]) => {
    const adapter = new PostgreSQLAdapter(checker());
    await adapter.setStatementTimeout(timeout);
    await adapter.setLockTimeout(timeout);
    expect(await value("SHOW statement_timeout")).toBe(shown);
    expect(await value("SHOW lock_timeout")).toBe(shown);
  });

  it.runIf(isTransactionTimeout())("sets a transaction timeout from version 17", async () => {
    await new PostgreSQLAdapter(checker()).setTransactionTimeout(30);
    expect(await value("SHOW transaction_timeout")).toBe("30s");
  });

  it.runIf(isTransactionTimeout())("sets no transaction timeout below version 17", async () => {
    await withOption("targetVersion", 16, async () => {
      await new PostgreSQLAdapter(checker()).setTransactionTimeout(30);
    });
    expect(await value("SHOW transaction_timeout")).toBe("0");
  });

  it("tells volatile defaults, partitioned tables and check constraints apart", async () => {
    const adapter = new PostgreSQLAdapter(checker());
    expect(await adapter.isDefaultVolatile("gen_random_uuid()")).toBe(true);
    expect(await adapter.isDefaultVolatile("now()")).toBe(false);
    expect(await adapter.isDefaultVolatile("no_such_function()")).toBe(true);
    expect(await adapter.isPartitionedTable("sample_parts")).toBe(true);
    expect(await adapter.isPartitionedTable("users")).toBe(false);
    await execute("ALTER TABLE users ADD CONSTRAINT sample_check CHECK (name <> 'x')");
    try {
      expect((await adapter.constraints("users", "name")).map((c) => c.name)).toEqual([
        "sample_check",
      ]);
      expect(await adapter.constraints("users", "nam")).toEqual([]);
    } finally {
      await execute("ALTER TABLE users DROP CONSTRAINT sample_check");
    }
  });

  it("sees writes blocked by its own transaction only", async () => {
    const adapter = new PostgreSQLAdapter(checker());
    expect(await adapter.isWritesBlocked()).toBe(false);
    await Base.transaction(async () => {
      await execute("LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE");
      expect(await adapter.isWritesBlocked()).toBe(true);
    });
    expect(await adapter.isWritesBlocked()).toBe(false);
  });

  it("stops a change between any two types it does not know to be safe", async () => {
    const types = {
      string: "character varying",
      text: "text",
      integer: "integer",
      bigint: "bigint",
      boolean: "boolean",
      date: "date",
      datetime: "timestamp without time zone",
      decimal: "numeric",
      float: "double precision",
      json: "json",
      jsonb: "jsonb",
      uuid: "uuid",
      binary: "bytea",
      inet: "inet",
      interval: "interval",
    };
    const adapter = new PostgreSQLAdapter(checker());
    const safe: string[] = [];
    for (const [from, sqlType] of Object.entries(types)) {
      for (const to of Object.keys(types)) {
        if (from === to) continue;
        const column = { limit: null, precision: null, scale: null } as never;
        if (await adapter.isChangeTypeSafe("users", "name", to, {}, column, sqlType)) {
          safe.push(`${from} to ${to}`);
        }
      }
    }
    expect(safe).toEqual(["string to text", "text to string"]);
  });
});

describe.runIf(isMysql() || isMariadb())("Adapters::MySQLAdapter", () => {
  it("reads the version and sets timeouts on the server", async () => {
    const adapter = isMariadb() ? new MariaDBAdapter(checker()) : new MySQLAdapter(checker());
    expect(String(await value("SELECT VERSION()"))).toContain(
      String(await adapter.serverVersion()),
    );
    expect(await adapter.isStrictMode()).toBe(true);
    await adapter.setStatementTimeout(1.5);
    await adapter.setLockTimeout(minutes(1));
    const setting = isMariadb() ? "@@max_statement_time" : "@@max_execution_time / 1000";
    expect(Number(await value(`SELECT ${setting}`))).toBe(1.5);
    expect(Number(await value("SELECT @@lock_wait_timeout"))).toBe(60);
    await execute(`SET ${isMariadb() ? "max_statement_time" : "max_execution_time"} = 0`);
    await execute("SET lock_wait_timeout = DEFAULT");
  });
});

describe("Adapters::MySQLAdapter on a stand-in connection", () => {
  function standIn(version: string) {
    const statements: string[] = [];
    const connection = {
      quote: (v: unknown) => (typeof v === "string" ? `'${v}'` : String(v)),
      selectAll: async (sql: string) => {
        statements.push(sql);
        return { first: () => ({ "VERSION()": version }) };
      },
    };
    return { statements, checker: { connection: async () => connection } as never };
  }

  it("answers for MySQL", async () => {
    const { statements, checker } = standIn("8.4.6-debug");
    const adapter = new MySQLAdapter(checker);
    expect([adapter.name(), adapter.minVersion()]).toEqual(["MySQL", "8.4"]);
    expect(adapter.isAddColumnDefaultSafe()).toBe(true);
    expect(String(await adapter.serverVersion())).toBe("8.4.6");
    await adapter.setStatementTimeout(1.0001);
    expect(statements).toEqual(["SELECT VERSION()", "SET max_execution_time = 1001"]);
  });

  it("answers for MariaDB", async () => {
    const { statements, checker } = standIn("11.8.2-MariaDB-ubu2404");
    const adapter = new MariaDBAdapter(checker);
    expect([adapter.name(), adapter.minVersion()]).toEqual(["MariaDB", "10.11"]);
    expect(String(await adapter.serverVersion())).toBe("11.8.2");
    await adapter.setStatementTimeout(minutes(2));
    expect(statements).toEqual(["SELECT VERSION()", "SET max_statement_time = 120"]);
  });
});

describe.skipIf(isSqlite())("StrongMigrations.targetVersion", () => {
  const adapter = () =>
    isPostgresql() ? new PostgreSQLAdapter(checker()) : new MySQLAdapter(checker());

  it.for([
    ["12.1", "12.1"],
    [12, "12"],
    [{ primary: 13 }, "13"],
  ] as const)("reads %j", async ([target, version]) => {
    await withOption("targetVersion", target, async () => {
      expect(String(await adapter().serverVersion())).toBe(version);
    });
  });

  it("is ignored outside development and test", async () => {
    await withOption("targetVersion", "1.0", () =>
      outsideDeveloperEnv(async () => {
        expect(String(await adapter().serverVersion())).not.toBe("1.0");
      }),
    );
  });
});

describe.skipIf(isSqlite())("the changeColumnDefault check", () => {
  it("passes once the printed setting is applied", async () => {
    class ChangeDefault extends TestMigration {
      async change(): Promise<void> {
        await this.changeColumnDefault("users", "name", { from: null, to: "Andy" });
      }
    }
    const { partialInserts } = Base;
    try {
      Base.partialInserts = true;
      await assertUnsafe(ChangeDefault, "this.config.activeRecord.partialInserts = false;");
      Base.partialInserts = false;
      await migrate(ChangeDefault);
      await migrate(ChangeDefault, { direction: "down" });
    } finally {
      Base.partialInserts = partialInserts;
    }
  });
});

class CallableUuidDefault extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "token", "uuid", { default: () => "gen_random_uuid()" });
  }
}

it.runIf(isPostgresql())("a callable default on a uuid column is told apart from a string", () =>
  assertUnsafe(CallableUuidDefault, /Strong Migrations does not support inspecting callable/),
);

it("a wrapped connection passes on every argument to columns", async () => {
  const columns = vi.fn(async () => []);
  await new WrappedConnection({ columns } as never).columns(
    ...(["users", "extra"] as unknown as [string]),
  );
  expect(columns).toHaveBeenCalledWith("users", "extra");
});
