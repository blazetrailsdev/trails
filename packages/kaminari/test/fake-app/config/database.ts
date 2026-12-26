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
    return `${import.meta.dirname}/../../../tmp/test_kaminari_${worker}.sqlite3`;
  }
  const dot = database.lastIndexOf(".");
  if (arunit.adapter !== "sqlite3" || dot < database.lastIndexOf("/")) {
    return `${database}_kaminari`;
  }
  return `${database.slice(0, dot)}_kaminari${database.slice(dot)}`;
}

const primary = {
  ...arunit,
  database: databaseName(),
  ...(arunit.adapter === "mysql2" ? { collation: "utf8mb4_bin" } : {}),
};

export default {
  test: {
    primary,
  },
};
