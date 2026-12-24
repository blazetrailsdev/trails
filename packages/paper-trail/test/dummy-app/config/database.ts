import { getEnv } from "@blazetrails/activesupport";
import {
  DEFAULT_CONNECTION,
  arunitConfiguration,
  type ConnectionName,
} from "../../../../activerecord/test/support/config.js";

const arunit = arunitConfiguration((getEnv("ARCONN") ?? DEFAULT_CONNECTION) as ConnectionName);

function databaseName(): string {
  const database = String(arunit.database);
  if (database === ":memory:") {
    const worker = getEnv("VITEST_POOL_ID") ?? "1";
    return `${import.meta.dirname}/../../../tmp/test_paper_trail_${worker}.sqlite3`;
  }
  const dot = database.lastIndexOf(".");
  if (arunit.adapter !== "sqlite3" || dot < database.lastIndexOf("/")) {
    return `${database}_paper_trail`;
  }
  return `${database.slice(0, dot)}_paper_trail${database.slice(dot)}`;
}

const primary = {
  ...arunit,
  database: databaseName(),
  ...(arunit.adapter === "mysql2" ? { collation: "utf8mb4_bin" } : {}),
};

export default {
  development: {
    primary: {
      adapter: "sqlite3",
      database: "db/development.sqlite3",
      pool: 5,
      timeout: 5000,
    },
  },
  test: {
    primary,
  },
  production: {
    primary: {
      adapter: "sqlite3",
      database: ":memory:",
    },
  },
};

export function isPostgres(): boolean {
  return arunit.adapter === "postgresql";
}

export function isMysql(): boolean {
  return arunit.adapter === "mysql2";
}
