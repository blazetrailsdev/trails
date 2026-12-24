import "@blazetrails/vitest-matchers";
import { expect } from "vitest";
import { Base, Migrator, VERSION, type Migration } from "@blazetrails/activerecord";
import { Notifications, type Duration } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { StrongMigrations } from "@blazetrails/strong-migrations";
import { Trails } from "@blazetrails/trailties";
import { connectionClass, schemaMigration } from "./support/active-record.js";
import { isMariadb, isMysql, isPostgresql } from "./support/helpers.js";

export { StrongMigrations };
export * from "./support/active-record.js";
export * from "./support/helpers.js";

export type MigrationClass = new () => Migration;

interface MigrateOptions {
  direction?: "up" | "down";
  version?: number;
}

export async function migrate(
  migration: MigrationClass | Migration,
  { direction = "up", version = 123 }: MigrateOptions = {},
): Promise<boolean> {
  try {
    await schemaMigration().deleteAllVersions();
    if (typeof migration === "function") migration = new migration();
    migration.version ||= version;
    if (direction === "down") {
      await schemaMigration().createVersion(String(migration.version));
    }
    const args = [schemaMigration(), connectionClass().internalMetadata] as const;
    await new Migrator(direction, [migration as never], ...args).migrate();
    return true;
  } catch (e) {
    throw (e as Error).cause ?? e;
  }
}

export async function assertRaises<E extends Error>(
  klass: abstract new (...args: never) => E,
  block: () => Promise<unknown>,
): Promise<E> {
  let error: unknown;
  try {
    await block();
  } catch (e) {
    error = e;
  }
  expect(error).toBeInstanceOf(klass);
  return error as E;
}

export async function assertUnsafe(
  migration: MigrationClass | Migration,
  message: string | RegExp | null = null,
  options: MigrateOptions = {},
): Promise<void> {
  const error = await assertRaises(StrongMigrations.UnsafeMigration, () =>
    migrate(migration, options),
  );
  if (message !== null) expect(error.message).toMatch(message);
}

export async function assertSafe(
  migration: MigrationClass,
  { direction, ...options }: MigrateOptions = {},
): Promise<void> {
  if (direction) {
    expect(await migrate(migration, { direction, ...options })).toBe(true);
  } else {
    expect(await migrate(migration, { direction: "up", ...options })).toBe(true);
    expect(await migrate(migration, { direction: "down", ...options })).toBe(true);
  }
}

export async function assertArgumentError(migration: MigrationClass): Promise<void> {
  await assertRaises(ArgumentError, () => migrate(migration));
}

export async function withOption<K extends keyof typeof StrongMigrations, T>(
  name: K,
  value: (typeof StrongMigrations)[K],
  block: () => Promise<T>,
): Promise<T> {
  const previousValue = StrongMigrations[name];
  try {
    StrongMigrations[name] = value;
    return await block();
  } finally {
    StrongMigrations[name] = previousValue;
  }
}

export function withStartAfter(startAfter: number, block: () => Promise<void>): Promise<void> {
  return withOption("startAfter", startAfter, block);
}

export function withTargetVersion(
  version: (typeof StrongMigrations)["targetVersion"],
  block: () => Promise<void>,
): Promise<void> {
  return withOption("targetVersion", version, block);
}

export function withAutoAnalyze(block: () => Promise<void>): Promise<void> {
  return withOption("autoAnalyze", true, block);
}

export async function withSafetyAssured(block: () => Promise<unknown>): Promise<void> {
  const previousValue = StrongMigrations.Checker.safe;
  try {
    StrongMigrations.Checker.safe = true;
    await block();
  } finally {
    StrongMigrations.Checker.safe = previousValue;
  }
}

export async function outsideDeveloperEnv(block: () => Promise<void>): Promise<void> {
  const previousValue = Trails.env;
  try {
    Trails.env = "production";
    await block();
  } finally {
    Trails.env = previousValue;
  }
}

export async function execute(sql: string): Promise<void> {
  await (await Base.leaseConnection()).execute(sql);
}

export async function withLockTimeout(
  lockTimeout: number | Duration,
  block: () => Promise<void>,
): Promise<void> {
  try {
    await withOption("lockTimeout", lockTimeout, block);
  } finally {
    await execute("RESET lock_timeout");
  }
}

export async function withLockedTable<T>(table: string, block: () => Promise<T>): Promise<T> {
  const pool = Base.connectionPool();
  const connection = await pool.checkout();

  try {
    if (isPostgresql()) {
      return (await connection.transaction(async () => {
        await connection.execute(
          `LOCK TABLE ${connection.quoteTableName(table)} IN ROW EXCLUSIVE MODE`,
        );
        return await block();
      })) as T;
    } else {
      try {
        await connection.execute(`LOCK TABLE ${connection.quoteTableName(table)} WRITE`);
        return await block();
      } finally {
        await connection.execute("UNLOCK TABLES");
      }
    }
  } finally {
    await pool.checkin(connection);
  }
}

export async function assertAnalyzed(migration: MigrationClass): Promise<void> {
  expect(await isAnalyzed(migration)).toBe(true);
}

export async function refuteAnalyzed(migration: MigrationClass): Promise<void> {
  expect(await isAnalyzed(migration)).toBe(false);
}

async function isAnalyzed(migration: MigrationClass): Promise<boolean> {
  const statements = await captureStatements(async () => {
    await migrate(migration, { direction: "up" });
  });
  await migrate(migration, { direction: "down" });
  return statements.some((s) => s.startsWith("ANALYZE"));
}

export async function captureStatements(block: () => Promise<unknown>): Promise<string[]> {
  const statements: string[] = [];
  await Notifications.subscribed(
    (...args: unknown[]) => {
      const payload = args.at(-1) as { name?: string; sql: string };
      if (payload.name !== "SCHEMA") statements.push(payload.sql);
    },
    "sql.active_record",
    block,
  );
  return statements;
}

export function arVersion(): number {
  return parseFloat(VERSION.STRING);
}

export function isAlgorithmOption(): boolean {
  return (isMysql() || isMariadb()) && arVersion() >= 8.2;
}

export function isLockOption(): boolean {
  return (isMysql() || isMariadb()) && arVersion() >= 8.2;
}

export function isEnforcedOption(): boolean {
  return isPostgresql() && arVersion() >= 8.2;
}

StrongMigrations.addCheck(function (method, args) {
  if (method === "addColumn" && args[1] === "forbidden") {
    this.stopBang("Cannot add forbidden column");
  }
});
