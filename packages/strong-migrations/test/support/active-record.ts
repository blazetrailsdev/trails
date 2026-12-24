import { afterAll } from "vitest";
import {
  Base,
  Migration,
  Schema,
  gemVersion,
  type ConnectionPool,
  type SchemaMigration,
} from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { getEnv } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import {
  DEFAULT_CONNECTION,
  arunitConfiguration,
  type ConnectionName,
} from "../../../activerecord/test/support/config.js";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";

fixtures({}, { useTransactionalTests: false });

const configurations = Base.configurations();

Trails.env = "test";

const arunit = arunitConfiguration((getEnv("ARCONN") ?? DEFAULT_CONNECTION) as ConnectionName);

export const adapter = arunit.adapter as "postgresql" | "mysql2" | "sqlite3";

const connectionOptions = {
  ...arunit,
  database: adapter === "sqlite3" ? ":memory:" : `${arunit.database}_strong_migrations`,
};

Base.configurations({ test: { primary: connectionOptions } });
await DatabaseTasks.create(Base.configurations().configsFor({ envName: "test", name: "primary" })!);
await Base.establishConnection();

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});

Migration.verbose = false;

export function migrationVersion(): number {
  return parseFloat(gemVersion().toString());
}

export const TestMigration = Migration.get(migrationVersion());
export const TestSchema = Schema;

export function schemaMigration(): SchemaMigration {
  return connectionClass().schemaMigration;
}

export function connectionClass(): ConnectionPool {
  return Base.connectionPool();
}

await schemaMigration().createTable();

await Schema.define({}, async (schema) => {
  if (adapter === "postgresql") {
    await schema.enableExtension("citext");

    await schema.enableExtension("btree_gist");
  }

  for (const table of [
    "users",
    "new_users",
    "orders",
    "devices",
    "cities_users",
    "items",
    "admins",
  ]) {
    if (await schema.tableExists(table)) await schema.dropTable(table);
  }

  if (adapter === "postgresql") {
    await schema.dropEnum("task_status", { ifExists: true });
  }

  await schema.createTable("users", (t) => {
    t.string("name");
    t.string("city");
    t.decimal("credit_score", { precision: 10, scale: 5 });
    t.timestamp("deleted_at");
    t.string("country", { limit: 20 });
    t.string("interval");
    t.text("description");
    if (adapter === "postgresql") t.column("code", "citext");
    t.references("order");
  });

  await schema.createTable("orders", () => {});

  await schema.createTable("devices", () => {});

  if (adapter === "postgresql") {
    await schema.createTable(
      "items",
      { id: false, options: "PARTITION BY LIST (customer_id)" },
      (t) => {
        t.integer("customer_id");
        t.string("name");
      },
    );
  }
});

export class User extends Base {
  declare name: string | null;
  declare city: string | null;
  declare deletedAt: unknown;
}
