import { it, expect, beforeAll, afterAll, vi } from "vitest";
import { describeIfPg, leasePgAdapter, PostgreSQLAdapter } from "./test-helper.js";
import { fixtures } from "../../../support/use-fixtures.js";

beforeAll(() => {
  vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describeIfPg("PostgresqlInfinityTest (trails)", () => {
  let adapter: PostgreSQLAdapter;
  beforeAll(async () => {
    adapter = await leasePgAdapter();
    await adapter.execute(`DROP TABLE IF EXISTS postgresql_infinities`);
    await adapter.execute(`
      CREATE TABLE postgresql_infinities (
        id serial primary key,
        "float" double precision,
        datetime timestamp,
        date date
      )
    `);
  });
  afterAll(async () => {
    await adapter.execute(`DROP TABLE IF EXISTS postgresql_infinities`);
  });
  fixtures([]);

  async function modelClass() {
    const { Base } = await import("../../../../lib/index.js");
    class PostgresqlInfinity extends Base {
      declare float: number;
      static tableName = "postgresql_infinities";
      static {
        this.attribute("id", "integer");
      }
    }
    await PostgresqlInfinity.loadSchema();
    return PostgresqlInfinity;
  }

  it("updateColumns with infinity on a float column", async () => {
    const M = await modelClass();
    const record = await M.create({});
    await record.updateColumns({ float: Number.POSITIVE_INFINITY });
    await record.reload();
    expect(record.float).toBe(Number.POSITIVE_INFINITY);
  });

  it("a number Infinity as the default of a datetime or date column", async () => {
    await adapter.changeColumnDefault("postgresql_infinities", "datetime", Infinity);
    await adapter.changeColumnDefault("postgresql_infinities", "date", -Infinity);
    await adapter.addColumn("postgresql_infinities", "ends_at", "datetime", { default: -Infinity });
    await adapter.addColumn("postgresql_infinities", "ends_on", "date", { default: Infinity });
    const [row] = Array.from(
      await adapter.execute(
        `INSERT INTO postgresql_infinities DEFAULT VALUES
         RETURNING datetime::text, date::text, ends_at::text, ends_on::text`,
      ),
    );
    expect(row).toEqual({
      datetime: "infinity",
      date: "-infinity",
      ends_at: "-infinity",
      ends_on: "infinity",
    });
  });
});
