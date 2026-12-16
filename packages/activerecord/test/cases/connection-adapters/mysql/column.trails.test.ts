import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SchemaCache } from "../../../../lib/connection-adapters/schema-cache.js";
import { Column as MysqlColumn } from "../../../../lib/connection-adapters/mysql/column.js";
import { TypeMetadata } from "../../../../lib/connection-adapters/mysql/type-metadata.js";
import { SqlTypeMetadata } from "../../../../lib/connection-adapters/sql-type-metadata.js";

async function dumpAndLoad(col: MysqlColumn): Promise<MysqlColumn> {
  const cache = new SchemaCache();
  cache.setColumns("t", [col]);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "column-dump-and-load-"));
  const filename = path.join(tmpDir, "schema_cache.json");
  try {
    await cache.dumpTo(filename);
    const back = (await SchemaCache._loadFrom(filename))!;
    return (back as unknown as { _columns: Map<string, MysqlColumn[]> })._columns.get("t")![0];
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

describe("MysqlColumn", () => {
  it("round-trips autoIncrement / unsigned / virtual through encodeWith/initWith", async () => {
    const original = new MysqlColumn(
      "id",
      null,
      null,
      new TypeMetadata(
        new SqlTypeMetadata({ sqlType: "bigint(20) unsigned", type: "integer", limit: 8 }),
        { extra: "auto_increment" },
      ),
      false,
    );
    const coder: Record<string, unknown> = {};
    original.encodeWith(coder);
    expect(Object.keys(coder)).not.toContain("unsigned");
    expect(Object.keys(coder)).not.toContain("auto_increment");
    expect(Object.keys(coder)).not.toContain("virtual");

    const restored = await dumpAndLoad(original);
    expect(restored.isAutoIncrement()).toBe(true);
    expect(restored.isUnsigned()).toBe(true);
    expect(restored.isVirtual()).toBe(false);
    expect(restored.sqlType).toBe("bigint(20) unsigned");
  });
});

describe("MySQL::TypeMetadata#deduplicated", () => {
  it("deduplicates the delegated SqlTypeMetadata and freezes itself", () => {
    const a = new TypeMetadata(new SqlTypeMetadata({ sqlType: "int", type: "integer" }), {
      extra: "auto_increment",
    });
    const b = new TypeMetadata(new SqlTypeMetadata({ sqlType: "int", type: "integer" }), {
      extra: "auto_increment",
    });
    const other = new TypeMetadata(new SqlTypeMetadata({ sqlType: "int", type: "integer" }));

    expect(a).toBe(b);
    expect(other).not.toBe(a);
    expect(other.__getobj__()).toBe(a.__getobj__());
    expect(Object.isFrozen(a.__getobj__())).toBe(true);
    expect(a.sqlType).toBe("int");
  });
});

describe("MySQL::TypeMetadata JSON round-trip", () => {
  it("recovers its own class and ivars from the sql_type_metadata payload", async () => {
    const meta = new TypeMetadata(
      new SqlTypeMetadata({ sqlType: "bigint(20)", type: "integer", limit: 8 }),
      { extra: "auto_increment" },
    );
    const back = (await dumpAndLoad(new MysqlColumn("id", null, null, meta))).sqlTypeMetadata!;

    expect(back).toBeInstanceOf(TypeMetadata);
    expect((back as TypeMetadata).extra).toBe("auto_increment");
    expect(back.limit).toBe(8);
    expect(back.equals(meta)).toBe(true);
  });

  it("delegates the Column reader to the metadata object", async () => {
    const col = new MysqlColumn(
      "id",
      null,
      null,
      new TypeMetadata(new SqlTypeMetadata({ sqlType: "bigint(20)", type: "integer" }), {
        extra: "auto_increment",
      }),
    );
    expect(col.sqlTypeMetadata).toBeInstanceOf(TypeMetadata);
    expect(col.extra).toBe("auto_increment");

    const restored = await dumpAndLoad(col);
    expect(restored.extra).toBe("auto_increment");
  });

  it("is null when no extra was given, mirroring `extra: nil` / `allow_nil: true`", () => {
    const meta = new TypeMetadata(
      new SqlTypeMetadata({ sqlType: "varchar(255)", type: "string", limit: 255 }),
    );
    expect(meta.extra).toBeNull();

    const col = new MysqlColumn(
      "name",
      null,
      null,
      new TypeMetadata(new SqlTypeMetadata({ sqlType: "varchar(255)", type: "string" })),
    );
    expect(col.extra).toBeNull();
    expect(col.isAutoIncrement()).toBe(false);
    expect(col.isVirtual()).toBe(false);
  });
});
