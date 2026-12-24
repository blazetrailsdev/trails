import type { Migration } from "@blazetrails/activerecord";
import type { Duration } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AbstractAdapter } from "./adapters/abstract-adapter.js";
import type { MariaDBAdapter } from "./adapters/mariadb-adapter.js";
import type { MySQLAdapter } from "./adapters/mysql-adapter.js";
import type { PostgreSQLAdapter } from "./adapters/postgresql-adapter.js";
import type { Checker } from "./checker.js";

declare module "@blazetrails/activerecord/migration.js" {
  // eslint-disable-next-line unused-imports/no-unused-vars
  interface Migration<A> {
    safetyAssured<T>(block: () => Promise<T>): Promise<T>;
    stopBang(message: string, options?: { header?: string }): never;
    /** @internal */
    strongMigrationsChecker(): Checker;
    /** @internal */
    _strongMigrationsChecker?: Checker;
  }
}

/** @noRailsEquivalent PERMANENT */
export type Check = (this: Migration, method: string, args: unknown[]) => unknown;

/** @noRailsEquivalent PERMANENT */
export type Timeout = number | string | Duration;

/** @noRailsEquivalent PERMANENT */
export type TargetVersion = string | number | Record<string, string | number>;

/** @noRailsEquivalent PERMANENT */
export interface StrongMigrationsNamespace {
  name: string;
  autoAnalyze: boolean;
  startAfter: number;
  checks: Check[];
  errorMessages: Record<string, string>;
  targetPostgresqlVersion: TargetVersion | null;
  targetMysqlVersion: TargetVersion | null;
  targetMariadbVersion: TargetVersion | null;
  enabledChecks: Record<string, { startAfter?: number | null }>;
  lockTimeout: Timeout | null;
  statementTimeout: Timeout | null;
  checkDown: boolean;
  targetVersion: TargetVersion | null;
  safeByDefault: boolean;
  targetSqlMode: string | null;
  lockTimeoutRetries: number;
  lockTimeoutRetryDelay: number | Duration;
  alphabetizeSchema: boolean;
  skippedDatabases: string[];
  removeInvalidIndexes: boolean;
  transactionTimeout: Timeout | null;
  lockTimeoutLimit: number | Duration | false | null;
  isDeveloperEnv(): boolean;
  env(): string;
  addCheck(block: Check): void;
  enableCheck(check: string, options?: { startAfter?: number | null }): void;
  disableCheck(check: string): void;
  isCheckEnabled(check: string, options?: { version?: number | null }): boolean;
  skipDatabase(database: string): void;
  VERSION: string;
  Error: typeof import("./strong-migrations.js").Error;
  UnsafeMigration: typeof import("./strong-migrations.js").UnsafeMigration;
  UnsupportedVersion: typeof import("./strong-migrations.js").UnsupportedVersion;
  Checker: typeof Checker;
  Adapters: {
    name: string;
    AbstractAdapter: typeof AbstractAdapter;
    MariaDBAdapter: typeof MariaDBAdapter;
    MySQLAdapter: typeof MySQLAdapter;
    PostgreSQLAdapter: typeof PostgreSQLAdapter;
  };
}

export const StrongMigrations = { name: "StrongMigrations" } as StrongMigrationsNamespace;
constSet(TopLevel, "StrongMigrations", StrongMigrations);
