import { describe, it, expect } from "vitest";
import { Mysql2Adapter } from "../../../lib/connection-adapters/mysql2-adapter.js";
import { MismatchedForeignKey } from "../../../lib/errors.js";

const FK_SQL =
  "ALTER TABLE `wheels` ADD CONSTRAINT `fk_wheels_vehicles` " +
  "FOREIGN KEY (`wheelable_id`) REFERENCES `vehicles` (`id`)";

const BIGINT_ID = { name: "id", sqlType: "bigint", type: "integer", isBigint: () => true };

function fkDriverError(): Error {
  const e = new Error("Cannot add foreign key constraint") as Error & { errno: number };
  e.errno = 1215;
  return e;
}

function makeAdapter(): Mysql2Adapter {
  const adapter = new Mysql2Adapter({ host: "localhost" });
  (adapter as unknown as { columnFor: unknown }).columnFor = async () => BIGINT_ID;
  return adapter;
}

describe("Mysql2Adapter mismatched foreign key translation", () => {
  it("sql-less translation yields a MismatchedForeignKey with the generic fallback message", async () => {
    const adapter = makeAdapter();
    const translated = await adapter.translateExceptionClass(fkDriverError(), null, null);
    expect(translated).toBeInstanceOf(MismatchedForeignKey);
    expect((translated as MismatchedForeignKey).message).toContain(
      "There is a mismatch between the foreign key and primary key column types",
    );
    expect((translated as MismatchedForeignKey).message).not.toContain("does not match column");
    await adapter.disconnectBang();
  });

  it("a sql-less MismatchedForeignKey picks up its details from the queryParser lambda", async () => {
    const adapter = makeAdapter();
    const sqlLess = (await adapter.translateExceptionClass(
      fkDriverError(),
      null,
      null,
    )) as MismatchedForeignKey;
    const rebuilt = (await sqlLess.setQuery(FK_SQL, [])) as MismatchedForeignKey;
    expect(rebuilt).toBeInstanceOf(MismatchedForeignKey);
    expect(rebuilt.message).toContain(
      "Column `wheelable_id` on table `wheels` does not match column `id` on `vehicles`",
    );
    expect(rebuilt.message).toContain("which has type `bigint`");
    expect(rebuilt.sql).toBe(FK_SQL);
    expect(rebuilt.stack).toBe(sqlLess.stack);
    await adapter.disconnectBang();
  });

  it("translating with the sql present carries the primary key column type into the message", async () => {
    const adapter = makeAdapter();
    const driverError = fkDriverError();
    const translated = (await adapter.translateExceptionClass(
      driverError,
      FK_SQL,
      [],
    )) as MismatchedForeignKey;

    expect(translated).toBeInstanceOf(MismatchedForeignKey);
    expect(translated.message).toContain(
      "Column `wheelable_id` on table `wheels` does not match column `id` on `vehicles`, " +
        "which has type `bigint`.",
    );
    expect(translated.message).toContain("`t.bigint :wheelable_id`");
    expect(translated.stack).toBe(driverError.stack);
    await adapter.disconnectBang();
  });

  it("log's rescue resolves the column lookup through set_query", async () => {
    const adapter = makeAdapter();
    const sqlLess = await adapter.translateExceptionClass(fkDriverError(), null, null);
    const raised = await adapter
      .log(FK_SQL, "SQL", [], [], false, false, async () => {
        throw sqlLess;
      })
      .catch((e: unknown) => e);

    expect(raised).toBeInstanceOf(MismatchedForeignKey);
    expect((raised as MismatchedForeignKey).message).toContain("which has type `bigint`.");
    expect((raised as MismatchedForeignKey).message).toContain(
      "\nOriginal message: Error: Cannot add foreign key constraint",
    );
    expect((raised as MismatchedForeignKey).stack).toBe((sqlLess as Error).stack);
    await adapter.disconnectBang();
  });

  it("an IF NOT EXISTS statement captures IF as the table, as Rails' pattern does", async () => {
    const adapter = makeAdapter();
    const sql =
      "CREATE TABLE IF NOT EXISTS `wheels` (`id` bigint, `wheelable_id` int, " +
      "FOREIGN KEY (`wheelable_id`) REFERENCES `vehicles` (`id`))";
    const translated = (await adapter.translateExceptionClass(
      fkDriverError(),
      sql,
      [],
    )) as MismatchedForeignKey;

    expect(translated).toBeInstanceOf(MismatchedForeignKey);
    expect(translated.message).toContain(
      "Column `wheelable_id` on table `IF` does not match column `id` on `vehicles`",
    );
    await adapter.disconnectBang();
  });
});
