import { describe, it, expect } from "vitest";
import { SchemaDumper } from "../../../../lib/connection-adapters/sqlite3/schema-dumper.js";
import { Column } from "../../../../lib/connection-adapters/sqlite3/column.js";
import { SqlTypeMetadata } from "../../../../lib/connection-adapters/sql-type-metadata.js";

function col(
  name: string,
  type: string,
  options: { defaultFunction?: string; generatedType?: "stored" | "virtual" } = {},
): Column {
  return new Column(
    name,
    null,
    null,
    new SqlTypeMetadata({ sqlType: type, type }),
    true,
    options.defaultFunction ?? null,
    { generatedType: options.generatedType ?? null },
  );
}

const dumper = await SchemaDumper.create({
  tables: () => [],
  columns: () => [],
  indexes: () => [],
  quote: (v: string) => `'${v}'`,
  queryValue: async () => 'CREATE TABLE "t" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL)',
} as any);
dumper.tableName = "t";

describe("SQLite3::SchemaDumper", () => {
  it("isDefaultPrimaryKey: true for integer columns", async () => {
    expect(await (dumper as any).isDefaultPrimaryKey(col("id", "integer"))).toBe(true);
  });

  it("isDefaultPrimaryKey: false for bigint columns", async () => {
    expect(await (dumper as any).isDefaultPrimaryKey(col("id", "bigint"))).toBe(false);
  });

  it("isExplicitPrimaryKeyDefault: true for bigint columns", async () => {
    expect(await (dumper as any).isExplicitPrimaryKeyDefault(col("id", "bigint"))).toBe(true);
  });

  it("prepareColumnOptions adds as/stored for virtual columns", async () => {
    const column = col("x", "string", { defaultFunction: "a + b", generatedType: "virtual" });
    const spec = await (dumper as any).prepareColumnOptions(column);
    expect(spec["as"]).toBe('"a + b"');
    expect(spec["stored"]).toBe(false);
  });

  it("extractExpressionForVirtualColumn returns JSON.stringify of defaultFunction", () => {
    expect(
      (dumper as any).extractExpressionForVirtualColumn(
        col("x", "string", { defaultFunction: "a + b" }),
      ),
    ).toBe('"a + b"');
  });
});
