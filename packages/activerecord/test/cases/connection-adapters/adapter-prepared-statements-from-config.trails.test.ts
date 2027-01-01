import { describe, it, expect } from "vitest";
import { PostgreSQLAdapter } from "../../../lib/connection-adapters/postgresql-adapter.js";
import { Mysql2Adapter } from "../../../lib/connection-adapters/mysql2-adapter.js";

describe("adapter prepared_statements from config", () => {
  it("applies default_prepared_statements to connection-string configs", () => {
    expect(new PostgreSQLAdapter({ host: "localhost", port: 59999 }).preparedStatements).toBe(true);
    expect(
      new Mysql2Adapter({ host: "localhost", port: 59999, database: "none" }).preparedStatements,
    ).toBe(false);
  });

  it("applies default_prepared_statements to hash configs", () => {
    expect(new PostgreSQLAdapter({ database: "none" }).preparedStatements).toBe(true);
    expect(new Mysql2Adapter({ database: "none" }).preparedStatements).toBe(false);
  });

  it("lets the config override the default", () => {
    expect(
      new PostgreSQLAdapter({ database: "none", preparedStatements: false }).preparedStatements,
    ).toBe(false);
    expect(
      new Mysql2Adapter({ database: "none", preparedStatements: true }).preparedStatements,
    ).toBe(true);
  });
});
