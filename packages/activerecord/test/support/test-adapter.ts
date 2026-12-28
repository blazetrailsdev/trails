import type { AbstractAdapter as DatabaseAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { TransactionManager } from "../../lib/connection-adapters/abstract/transaction.js";
import { activeLane, testConfigurationHashes } from "./connection.js";

export const adapterType: "sqlite" | "postgres" | "mysql" = activeLane();

export type TestDatabaseAdapter = DatabaseAdapter;

/** @internal */
export type LeasedTestAdapter = DatabaseAdapter & {
  transactionManager: TransactionManager;
  withinNewTransaction<T>(
    opts: { isolation?: string | null; joinable?: boolean },
    fn: (tx?: unknown) => Promise<T> | T,
  ): Promise<T>;
  currentTransaction(): unknown;
  openTransactions(): number;
};

const _primaryConfiguration: Record<string, unknown> = {
  ...(await testConfigurationHashes()).envConfig.configurationHash,
};

/** @internal */
export let newRawTestAdapter: () => DatabaseAdapter;

if (adapterType === "postgres") {
  const { PostgreSQLAdapter } = await import("../../lib/connection-adapters/postgresql-adapter.js");
  newRawTestAdapter = () => new PostgreSQLAdapter(_primaryConfiguration);
} else if (adapterType === "mysql") {
  const { Mysql2Adapter } = await import("../../lib/connection-adapters/mysql2-adapter.js");
  newRawTestAdapter = () => new Mysql2Adapter(_primaryConfiguration);
} else {
  const { SQLite3Adapter } = await import("../../lib/connection-adapters/sqlite3-adapter.js");
  newRawTestAdapter = () => new SQLite3Adapter(_primaryConfiguration);
}
