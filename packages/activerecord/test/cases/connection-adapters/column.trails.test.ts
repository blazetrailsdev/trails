import { describe, it, expect } from "vitest";
import { Column, NullColumn } from "../../../lib/connection-adapters/column.js";
import { SqlTypeMetadata } from "../../../lib/connection-adapters/sql-type-metadata.js";

function makeMetadata(
  overrides: {
    sqlType?: string;
    type?: string;
    limit?: number | null;
    precision?: number | null;
    scale?: number | null;
  } = {},
): SqlTypeMetadata {
  return new SqlTypeMetadata({
    sqlType: "varchar",
    type: "string",
    ...overrides,
  });
}

describe("Column", () => {
  it("isBigint returns true for bigint sql_type", () => {
    const col = new Column("id", null, null, makeMetadata({ sqlType: "bigint" }));
    expect(col.isBigint()).toBe(true);
  });

  it("isBigint returns true for bigint with extra info", () => {
    const col = new Column("id", null, null, makeMetadata({ sqlType: "bigint unsigned" }));
    expect(col.isBigint()).toBe(true);
  });

  it("isBigint returns false for integer sql_type", () => {
    const col = new Column("id", null, null, makeMetadata({ sqlType: "integer" }));
    expect(col.isBigint()).toBe(false);
  });

  it("isBigint returns false when no sql_type_metadata", () => {
    const col = new Column("id", null, null);
    expect(col.isBigint()).toBe(false);
  });

  it("humanName converts underscore name to human form", () => {
    const col = new Column("first_name", null, null, makeMetadata());
    expect(col.humanName()).toBe("First name");
  });

  it("humanName handles simple name", () => {
    const col = new Column("email", null, null, makeMetadata());
    expect(col.humanName()).toBe("Email");
  });

  it("isAutoIncrementedByDb returns false by default", () => {
    const col = new Column("id", null, null, makeMetadata());
    expect(col.isAutoIncrementedByDb()).toBe(false);
  });

  it("isAutoPopulated returns false when no default function", () => {
    const col = new Column("name", null, null, makeMetadata());
    expect(col.isAutoPopulated()).toBe(false);
  });

  it("isAutoPopulated returns true when default function set", () => {
    const col = new Column("created_at", null, null, makeMetadata(), true, "now()");
    expect(col.isAutoPopulated()).toBe(true);
  });

  it("isVirtual returns false by default", () => {
    const col = new Column("name", null, null, makeMetadata());
    expect(col.isVirtual()).toBe(false);
  });

  it("type returns semantic type, not raw sql type", () => {
    const col = new Column(
      "created_at",
      null,
      null,
      new SqlTypeMetadata({ sqlType: "timestamp without time zone", type: "datetime" }),
    );
    expect(col.type).toBe("datetime");
    expect(col.sqlType).toBe("timestamp without time zone");
  });

  it("type is null when no semantic type is set", () => {
    const col = new Column("body", null, null, new SqlTypeMetadata({ sqlType: "text" }));
    expect(col.type).toBeNull();
  });

  it("type returns null when no sqlTypeMetadata", () => {
    const col = new Column("name", null, null);
    expect(col.type).toBeNull();
  });
});

describe("NullColumn", () => {
  it("has empty name", () => {
    const col = new NullColumn("");
    expect(col.name).toBe("");
  });

  it("has null default", () => {
    const col = new NullColumn("");
    expect(col.default).toBeNull();
  });

  it("deduplicate returns self and triggers sqlTypeMetadata deduplication", () => {
    const meta = makeMetadata();
    const col = new Column("name", null, null, meta);
    expect(col.deduplicate()).toBe(col);
    expect(col.sqlTypeMetadata).toBe(meta.deduplicate());
  });

  it("deduplicate is a no-op when sqlTypeMetadata is null", () => {
    const col = new Column("name", null, null, null);
    expect(() => col.deduplicate()).not.toThrow();
    expect(col.deduplicate()).toBe(col);
  });

  it("new returns the registered instance for an equal column", () => {
    const first = new Column("dedup_new", null, null, makeMetadata());
    const second = new Column("dedup_new", null, null, makeMetadata());
    expect(Object.isFrozen(first)).toBe(true);
    expect(second).toBe(first);
  });

  it("negate is deduplicate", () => {
    const first = new Column("dedup_negate", null, null, makeMetadata());
    expect(new Column("dedup_negate", null, null, makeMetadata()).negate()).toBe(first);
    expect(makeMetadata({ sqlType: "dedup_negate" }).negate()).toBe(
      makeMetadata({ sqlType: "dedup_negate" }).deduplicate(),
    );
  });

  it("keeps a registry per class", () => {
    expect(Column.registry()).toBe(Column.registry());
    expect(Column.registry()).not.toBe(SqlTypeMetadata.registry());
  });

  it("gives a subclass its own registry", () => {
    const parent = Column.registry();
    class SubColumn extends Column {}
    expect(SubColumn.registry()).not.toBe(parent);
    expect(Column.registry()).toBe(parent);
  });
});
