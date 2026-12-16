import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SchemaCache } from "../../../../lib/connection-adapters/schema-cache.js";
import { Column } from "../../../../lib/connection-adapters/postgresql/column.js";
import { TypeMetadata } from "../../../../lib/connection-adapters/postgresql/type-metadata.js";
import { SqlTypeMetadata } from "../../../../lib/connection-adapters/sql-type-metadata.js";

async function dumpAndLoad(col: Column): Promise<Column> {
  const cache = new SchemaCache();
  cache.setColumns("t", [col]);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "column-dump-and-load-"));
  const filename = path.join(tmpDir, "schema_cache.json");
  try {
    await cache.dumpTo(filename);
    const back = (await SchemaCache._loadFrom(filename))!;
    return (back as unknown as { _columns: Map<string, Column[]> })._columns.get("t")![0];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe("PostgreSQL::Column JSON round-trip", () => {
  it("preserves the subclass and its state through the schema-cache dump", async () => {
    const col = new Column(
      "tags",
      null,
      null,
      new TypeMetadata(new SqlTypeMetadata({ sqlType: "character varying[]", type: "string" }), {
        oid: 1015,
        fmod: -1,
      }),
      true,
      null,
      { serial: false, identity: "a", generated: "s" },
    );

    const coder: Record<string, unknown> = {};
    col.encodeWith(coder);
    const back = await dumpAndLoad(col);

    expect(Object.keys(coder).sort()).toEqual(
      [
        "cast_type",
        "collation",
        "comment",
        "default",
        "default_function",
        "generated",
        "identity",
        "name",
        "null",
        "serial",
        "sql_type_metadata",
      ].sort(),
    );
    expect(back).toBeInstanceOf(Column);
    expect(back.isArray()).toBe(true);
    expect(back.oid).toBe(1015);
    expect(back.fmod).toBe(-1);
    expect(back.isIdentity()).toBe(true);
    expect(back.isVirtual()).toBe(true);
    expect(back).toEqual(col);
  });
});

describe("PostgreSQL::TypeMetadata JSON round-trip", () => {
  it("recovers its own class and ivars from the sql_type_metadata payload", async () => {
    const meta = new TypeMetadata(
      new SqlTypeMetadata({ sqlType: "numeric(10,2)", type: "decimal", precision: 10, scale: 2 }),
      { oid: 1700, fmod: 655366 },
    );
    const back = (await dumpAndLoad(new Column("n", null, null, meta))).sqlTypeMetadata!;

    expect(back).toBeInstanceOf(TypeMetadata);
    expect((back as TypeMetadata).oid).toBe(1700);
    expect((back as TypeMetadata).fmod).toBe(655366);
    expect(back.sqlType).toBe("numeric(10,2)");
    expect(back.equals(meta)).toBe(true);
  });

  it("delegates the Column readers to the metadata object", () => {
    const col = new Column(
      "n",
      null,
      null,
      new TypeMetadata(new SqlTypeMetadata({ sqlType: "int4", type: "integer" }), {
        oid: 23,
        fmod: -1,
      }),
    );
    expect(col.sqlTypeMetadata).toBeInstanceOf(TypeMetadata);
    expect(col.oid).toBe(23);
    expect(col.fmod).toBe(-1);
  });
});
