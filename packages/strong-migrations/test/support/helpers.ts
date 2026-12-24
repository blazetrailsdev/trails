import { Base } from "@blazetrails/activerecord";
import { adapter } from "./active-record.js";

const mariadbServer =
  adapter === "mysql2" &&
  ((await Base.leaseConnection()) as unknown as { isMariadb(): boolean }).isMariadb();

const postgresqlServerVersion = adapter === "postgresql" ? await serverVersion() : null;

async function serverVersion(): Promise<number> {
  const result = await (await Base.leaseConnection()).selectAll("SHOW server_version_num");
  return Math.floor(Number(result.first()!["server_version_num"]) / 10000);
}

export function isPostgresql(): boolean {
  return adapter === "postgresql";
}

export function isMysql(): boolean {
  return adapter === "mysql2" && !mariadbServer;
}

export function isMariadb(): boolean {
  return adapter === "mysql2" && mariadbServer;
}

export function isSqlite(): boolean {
  return adapter === "sqlite3";
}

export function postgresqlVersion(): number {
  return postgresqlServerVersion!;
}

export function isTransactionTimeout(): boolean {
  return isPostgresql() && postgresqlVersion() >= 17;
}
