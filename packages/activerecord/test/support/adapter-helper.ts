import type { AbstractAdapter as DatabaseAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import { adapterType, ambientPoolConfiguration } from "./test-adapter.js";
import { constDefined, rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Base } from "../../lib/base.js";
import { ConnectionAdapters } from "../../lib/namespaces.js";

export type AdapterClassName =
  | "SQLite3Adapter"
  | "PostgreSQLAdapter"
  | "Mysql2Adapter"
  | "TrilogyAdapter";

export function currentAdapter(...types: AdapterClassName[]): boolean {
  return types.some(
    (type) =>
      constDefined(ConnectionAdapters, type) &&
      rbClassInheritedP(
        Base.connectionPool().dbConfig.adapterClass(),
        constGet(ConnectionAdapters, type),
      ),
  );
}

function poolConfigurationHash(): Record<string, unknown> {
  return Base.isConnected()
    ? Base.connectionPool().dbConfig.configurationHash
    : ambientPoolConfiguration();
}

export function inMemoryDb(): boolean {
  return currentAdapter("SQLite3Adapter") && poolConfigurationHash().database === ":memory:";
}

export function sqlite3AdapterStrictStringsDisabled(): boolean {
  return currentAdapter("SQLite3Adapter") && !poolConfigurationHash().strict;
}

export async function mysqlEnforcingGtidConsistency(): Promise<boolean> {
  return (
    currentAdapter("Mysql2Adapter", "TrilogyAdapter") &&
    "ON" ===
      (await (
        (await Base.leaseConnection()) as unknown as {
          showVariable(name: string): Promise<unknown>;
        }
      ).showVariable("enforce_gtid_consistency"))
  );
}

const mysqlServer = adapterType === "mysql" ? await import("./mysql-server-version.js") : undefined;

export function supportsDefaultExpression(): boolean | undefined {
  if (currentAdapter("PostgreSQLAdapter")) {
    return true;
  } else if (currentAdapter("Mysql2Adapter", "TrilogyAdapter")) {
    const conn = mysqlServer!;
    return (
      (conn.isMariaDb && (conn.serverVersion?.compare("10.2.1") ?? -1) >= 0) ||
      (!conn.isMariaDb && (conn.serverVersion?.compare("8.0.13") ?? -1) >= 0)
    );
  }
  return undefined;
}

export function supportsNonUniqueConstraintName(): boolean {
  if (currentAdapter("Mysql2Adapter", "TrilogyAdapter")) {
    const conn = mysqlServer!;
    return conn.isMariaDb;
  } else {
    return false;
  }
}

export function supportsTextColumnWithDefault(): boolean {
  if (currentAdapter("Mysql2Adapter", "TrilogyAdapter")) {
    const conn = mysqlServer!;
    return conn.isMariaDb && (conn.serverVersion?.compare("10.2.1") ?? -1) >= 0;
  } else {
    return true;
  }
}

export function supportsSqlStandardDropConstraint(): boolean {
  if (currentAdapter("SQLite3Adapter")) {
    return false;
  } else if (currentAdapter("Mysql2Adapter", "TrilogyAdapter")) {
    const conn = mysqlServer!;
    if (conn.isMariaDb) {
      return (conn.serverVersion?.compare("10.3.13") ?? -1) >= 0;
    } else {
      return (conn.serverVersion?.compare("8.0.19") ?? -1) >= 0;
    }
  } else {
    return true;
  }
}

type ExtensionConnection = {
  supportsExtensions(): boolean;
  extensionEnabled(name: string): Promise<boolean>;
  enableExtension(name: string, options?: Record<string, unknown>): Promise<void>;
  disableExtension(name: string, options?: Record<string, unknown>): Promise<void>;
  reconnectBang(): Promise<void>;
  commitDbTransaction(): Promise<unknown>;
  isTransactionOpen(): boolean;
};

export async function enableExtensionBang(
  extension: string,
  connection: ExtensionConnection,
): Promise<false | void> {
  if (!connection.supportsExtensions()) return false;
  if (await connection.extensionEnabled(extension)) return connection.reconnectBang();

  await connection.enableExtension(extension);
  if (connection.isTransactionOpen()) await connection.commitDbTransaction();
  return connection.reconnectBang();
}

export async function disableExtensionBang(
  extension: string,
  connection: ExtensionConnection,
): Promise<boolean | void> {
  if (!connection.supportsExtensions()) return false;
  if (!(await connection.extensionEnabled(extension))) return true;

  await connection.disableExtension(extension, { force: "cascade" });
  return connection.reconnectBang();
}

export const AdapterHelper = {
  currentAdapter,
  inMemoryDb,
  sqlite3AdapterStrictStringsDisabled,
  mysqlEnforcingGtidConsistency,
  supportsDefaultExpression,
  supportsNonUniqueConstraintName,
  supportsTextColumnWithDefault,
  supportsSqlStandardDropConstraint,
  enableExtensionBang,
  disableExtensionBang,
};

type RawDriverHandle = { query(sql: string): Promise<unknown> } | null;

function rawDriverHandle(conn: DatabaseAdapter): RawDriverHandle {
  if (adapterType === "postgres") {
    return (conn as unknown as { _rawConnection: RawDriverHandle })._rawConnection;
  }
  return (conn as unknown as { _rawConnection: RawDriverHandle })._rawConnection;
}

export async function rawTransactionOpen(conn: DatabaseAdapter): Promise<boolean> {
  if (adapterType === "postgres" || adapterType === "mysql") {
    const raw = rawDriverHandle(conn);
    if (!raw) return false;
    try {
      await raw.query("SAVEPOINT transaction_test");
      await raw.query("RELEASE SAVEPOINT transaction_test");
      return true;
    } catch {
      return false;
    }
  }
  try {
    await (
      conn as unknown as { _rawConnection: { transaction(mode: null, block: () => null): unknown } }
    )._rawConnection.transaction(null, () => null);
    return false;
  } catch {
    return true;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function remoteDisconnect(conn: DatabaseAdapter): Promise<void> {
  if (adapterType === "postgres") {
    if (!(await activePredicate(conn))) {
      await conn.verifyBang();
    }
    const raw = (
      conn as unknown as {
        _rawConnection: { query(sql: string): Promise<unknown> } | null;
      }
    )._rawConnection;
    if (!raw) return;
    if (!(await rawTransactionOpen(conn))) {
      await raw.query("begin");
    }
    await raw.query("set idle_in_transaction_session_timeout = '10ms'");
    await sleep(50);
  } else if (adapterType === "mysql") {
    await (
      conn as unknown as {
        internalExecute(
          sql: string,
          name?: string,
          binds?: unknown[],
          opts?: { materializeTransactions?: boolean },
        ): Promise<unknown>;
      }
    ).internalExecute("set @@wait_timeout=1", "SQL", [], { materializeTransactions: false });
    await sleep(1200);
  }
}

export async function activePredicate(conn: DatabaseAdapter): Promise<boolean> {
  if (adapterType === "postgres") {
    const raw = (
      conn as unknown as {
        _rawConnection: { query(sql: string): Promise<unknown> } | null;
      }
    )._rawConnection;
    if (!raw) return false;
    try {
      await raw.query(";");
      return true;
    } catch {
      return false;
    }
  }
  if (adapterType === "mysql") {
    const raw = (conn as unknown as { _rawConnection: { ping(): Promise<boolean> } | null })
      ._rawConnection;
    if (!raw) return false;
    try {
      return await raw.ping();
    } catch {
      return false;
    }
  }
  return conn.active();
}
