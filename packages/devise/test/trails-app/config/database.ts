import { getEnv } from "@blazetrails/activesupport";
import {
  DEFAULT_CONNECTION,
  SQLITE_FIXTURE_DATABASE,
  driverConfig,
  mysqlPreparedStatements,
  mysqlSettings,
  postgresSettings,
} from "../../../../activerecord/test/support/config.js";

function arunitConfiguration(): Record<string, unknown> {
  switch (getEnv("ARCONN") ?? DEFAULT_CONNECTION) {
    case "postgresql":
      return {
        adapter: "postgresql",
        ...driverConfig(postgresSettings()),
        minMessages: "warning",
      };
    case "mysql2":
      return {
        adapter: "mysql2",
        ...driverConfig(mysqlSettings()),
        encoding: "utf8mb4",
        preparedStatements: mysqlPreparedStatements(),
        variables: { time_zone: "+00:00" },
      };
    case "sqlite3_mem":
      return { adapter: "sqlite3", database: ":memory:" };
    default:
      return {
        adapter: "sqlite3",
        timeout: 5000,
        strict: true,
        database: getEnv("AR_TEST_WORKER_DB") || SQLITE_FIXTURE_DATABASE,
      };
  }
}

const arunit = arunitConfiguration();

function databaseName(): string {
  const database = String(arunit.database);
  if (database === ":memory:") {
    const worker = getEnv("VITEST_POOL_ID") ?? "1";
    return `${import.meta.dirname}/../../../tmp/test_devise_${worker}.sqlite3`;
  }
  const dot = database.lastIndexOf(".");
  if (arunit.adapter !== "sqlite3" || dot < database.lastIndexOf("/")) {
    return `${database}_devise`;
  }
  return `${database.slice(0, dot)}_devise${database.slice(dot)}`;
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
};
