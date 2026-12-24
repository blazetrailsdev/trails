import { mattrAccessor, onLoad } from "@blazetrails/activesupport";
import { SchemaDumper as ActiveRecordSchemaDumper } from "@blazetrails/activerecord/schema-dumper.js";
import {
  Migration as ActiveRecordMigration,
  MigrationContext as ActiveRecordMigrationContext,
  Migrator as ActiveRecordMigrator,
} from "@blazetrails/activerecord";
import { File } from "@blazetrails/ruby-compat/file";
import { prepend } from "@blazetrails/ruby-compat/include";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { AbstractAdapter } from "./adapters/abstract-adapter.js";
import { MariaDBAdapter } from "./adapters/mariadb-adapter.js";
import { MySQLAdapter } from "./adapters/mysql-adapter.js";
import { PostgreSQLAdapter } from "./adapters/postgresql-adapter.js";
import { Checker } from "./checker.js";
import { MigrationContext } from "./migration-context.js";
import { Migration } from "./migration.js";
import { Migrator } from "./migrator.js";
import { StrongMigrations, type Check } from "./namespaces.js";
import { SchemaDumper } from "./schema-dumper.js";
import { VERSION } from "./version.js";

export class Error extends StandardError {}

export class UnsafeMigration extends Error {}

export class UnsupportedVersion extends Error {}

type LockTimeoutLimit = (typeof StrongMigrations)["lockTimeoutLimit"];

let _lockTimeoutLimit: LockTimeoutLimit | undefined;

export function isDeveloperEnv(): boolean {
  return StrongMigrations.env() === "development" || StrongMigrations.env() === "test";
}

export function env(): string {
  if (TopLevel.Trails?.env !== undefined) {
    return String(TopLevel.Trails.env);
  } else {
    return ENV["RACK_ENV"] ?? "production";
  }
}

export function lockTimeoutLimit(): LockTimeoutLimit {
  if (_lockTimeoutLimit === undefined) {
    _lockTimeoutLimit = StrongMigrations.isDeveloperEnv() ? false : 10;
  }
  return _lockTimeoutLimit;
}

export function setLockTimeoutLimit(value: LockTimeoutLimit): void {
  _lockTimeoutLimit = value;
}

export function addCheck(block: Check): void {
  StrongMigrations.checks.push(block);
}

export function enableCheck(
  check: string,
  { startAfter = null }: { startAfter?: number | null } = {},
): void {
  StrongMigrations.enabledChecks[check] = { startAfter };
}

export function disableCheck(check: string): void {
  delete StrongMigrations.enabledChecks[check];
}

export function isCheckEnabled(
  check: string,
  { version = null }: { version?: number | null } = {},
): boolean {
  if (StrongMigrations.enabledChecks[check]) {
    const startAfter =
      StrongMigrations.enabledChecks[check].startAfter ?? StrongMigrations.startAfter;
    return version == null || version > startAfter;
  } else {
    return false;
  }
}

export function skipDatabase(database: string): void {
  StrongMigrations.skippedDatabases.push(database);
}

mattrAccessor.call(
  StrongMigrations,
  "autoAnalyze",
  "startAfter",
  "checks",
  "errorMessages",
  "targetPostgresqlVersion",
  "targetMysqlVersion",
  "targetMariadbVersion",
  "enabledChecks",
  "lockTimeout",
  "statementTimeout",
  "checkDown",
  "targetVersion",
  "safeByDefault",
  "targetSqlMode",
  "lockTimeoutRetries",
  "lockTimeoutRetryDelay",
  "alphabetizeSchema",
  "skippedDatabases",
  "removeInvalidIndexes",
  "transactionTimeout",
);
StrongMigrations.autoAnalyze = false;
StrongMigrations.startAfter = 0;
StrongMigrations.lockTimeoutRetries = 0;
StrongMigrations.lockTimeoutRetryDelay = 10;
StrongMigrations.checks = [];
StrongMigrations.safeByDefault = false;
StrongMigrations.checkDown = false;
StrongMigrations.alphabetizeSchema = false;
StrongMigrations.skippedDatabases = [];
StrongMigrations.removeInvalidIndexes = false;

Object.assign(StrongMigrations, {
  VERSION,
  Error,
  UnsafeMigration,
  UnsupportedVersion,
  Checker,
  Adapters: {
    name: "StrongMigrations::Adapters",
    AbstractAdapter,
    MariaDBAdapter,
    MySQLAdapter,
    PostgreSQLAdapter,
  },
  isDeveloperEnv,
  env,
  addCheck,
  enableCheck,
  disableCheck,
  isCheckEnabled,
  skipDatabase,
} satisfies Partial<typeof StrongMigrations>);

Object.defineProperty(StrongMigrations, "lockTimeoutLimit", {
  get: lockTimeoutLimit,
  set: setLockTimeoutLimit,
});

onLoad("active_record", () => {
  prepend(ActiveRecordMigration, Migration);
  prepend(ActiveRecordMigrationContext, MigrationContext);
  prepend(ActiveRecordMigrator, Migrator);
  prepend({ prototype: ActiveRecordSchemaDumper }, SchemaDumper);
});

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);

export { StrongMigrations };
