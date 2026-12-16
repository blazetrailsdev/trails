import { describe, it, expect, vi } from "vitest";
import {
  createSchemaDumper,
  virtualTableExists,
  isColumnTheRowid,
  dataSourceSql,
  quotedScope,
  assertValidDeferrable,
  extractGeneratedType,
  newColumnFromField,
} from "../../../../lib/connection-adapters/sqlite3/schema-statements.js";
import { SqlTypeMetadata } from "../../../../lib/connection-adapters/sql-type-metadata.js";
import { Column } from "../../../../lib/connection-adapters/sqlite3/column.js";
import { SchemaDumper } from "../../../../lib/connection-adapters/sqlite3/schema-dumper.js";
import { SQLite3Adapter } from "../../../../lib/connection-adapters/sqlite3-adapter.js";

const _extractValueFromDefault = (default_: string | null) =>
  SQLite3Adapter.prototype.extractValueFromDefault.call(null, default_);

const quoter = {
  quote: (value: unknown) => `'${String(value).replace(/'/g, "''")}'`,
  dataSourceSql: (name?: string, options?: { type?: string }) =>
    dataSourceSql.call(quoter, name, options),
};

describe("SQLite3::SchemaStatements", () => {
  describe("createSchemaDumper", () => {
    it("returns a SchemaDumper instance", async () => {
      const fakeAdapter = {} as any;
      expect(await createSchemaDumper.call(fakeAdapter, {})).toBeInstanceOf(SchemaDumper);
    });
  });

  describe("virtualTableExists", () => {
    it("returns true when a matching virtual table row is found", async () => {
      const fakeAdapter = {
        ...quoter,
        queryValues: vi.fn().mockResolvedValue(["virtual_tab"]),
      } as any;
      expect(await virtualTableExists.call(fakeAdapter, "virtual_tab")).toBe(true);
    });

    it("returns false when no matching row is found", async () => {
      const fakeAdapter = {
        ...quoter,
        queryValues: vi.fn().mockResolvedValue([]),
      } as any;
      expect(await virtualTableExists.call(fakeAdapter, "no_such_table")).toBe(false);
    });

    it("scopes the data_source_sql probe to VIRTUAL TABLE under the SCHEMA name", async () => {
      const fakeAdapter = { ...quoter, queryValues: vi.fn().mockResolvedValue([]) } as any;
      await virtualTableExists.call(fakeAdapter, "my_vtab");
      expect(fakeAdapter.queryValues).toHaveBeenCalledWith(
        dataSourceSql.call(fakeAdapter, "my_vtab", { type: "VIRTUAL TABLE" }),
        "SCHEMA",
      );
    });
  });

  describe("_extractValueFromDefault", () => {
    it("returns null for null input", () => {
      expect(_extractValueFromDefault(null)).toBeNull();
    });

    it("returns null for NULL string", () => {
      expect(_extractValueFromDefault("NULL")).toBeNull();
      expect(_extractValueFromDefault("null")).toBeNull();
    });

    it("unquotes single-quoted strings", () => {
      expect(_extractValueFromDefault("'hello'")).toBe("hello");
      expect(_extractValueFromDefault("'it''s'")).toBe("it's");
    });

    it("unquotes double-quoted strings", () => {
      expect(_extractValueFromDefault('"hello"')).toBe("hello");
    });

    it("returns numeric strings as-is", () => {
      expect(_extractValueFromDefault("42")).toBe("42");
      expect(_extractValueFromDefault("-3.14")).toBe("-3.14");
    });

    it("converts hex blob literals to Buffer", () => {
      const result = _extractValueFromDefault("x'DEADBEEF'");
      expect(Buffer.isBuffer(result)).toBe(true);
      expect((result as Buffer).toString("hex").toUpperCase()).toBe("DEADBEEF");
    });

    it("returns null for unrecognized expressions", () => {
      expect(_extractValueFromDefault("now()")).toBeNull();
    });
  });

  describe("isColumnTheRowid", () => {
    it("returns true for single INTEGER primary key", () => {
      const field = { type: "INTEGER", pk: 1 };
      const defs = [{ pk: 1 }, { pk: 0 }];
      expect(isColumnTheRowid(field, defs)).toBe(true);
    });

    it("returns false for composite primary key", () => {
      const field = { type: "INTEGER", pk: 1 };
      const defs = [{ pk: 1 }, { pk: 1 }];
      expect(isColumnTheRowid(field, defs)).toBe(false);
    });

    it("returns false for non-INTEGER type", () => {
      const field = { type: "TEXT", pk: 1 };
      expect(isColumnTheRowid(field, [{ pk: 1 }])).toBe(false);
    });

    it("returns false for non-PK column", () => {
      const field = { type: "INTEGER", pk: 0 };
      expect(isColumnTheRowid(field, [{ pk: 0 }])).toBe(false);
    });
  });

  describe("dataSourceSql", () => {
    it("returns default table/view query with no args", () => {
      const sql = dataSourceSql.call(quoter);
      expect(sql).toContain("pragma_table_list");
      expect(sql).toContain("'table','view'");
    });

    it("filters by name when provided", () => {
      expect(dataSourceSql.call(quoter, "users")).toContain("name = 'users'");
    });

    it("filters by BASE TABLE type", () => {
      expect(dataSourceSql.call(quoter, undefined, { type: "BASE TABLE" })).toContain("'table'");
    });

    it("filters by VIEW type", () => {
      expect(dataSourceSql.call(quoter, undefined, { type: "VIEW" })).toContain("'view'");
    });

    it("filters by VIRTUAL TABLE type", () => {
      expect(dataSourceSql.call(quoter, undefined, { type: "VIRTUAL TABLE" })).toContain(
        "'virtual'",
      );
    });
  });

  describe("quotedScope", () => {
    it("returns empty scope with no args", () => {
      expect(quotedScope.call(quoter)).toEqual({});
    });

    it("includes quoted name", () => {
      expect(quotedScope.call(quoter, "users")).toMatchObject({ name: "'users'" });
    });

    it("escapes single quotes in name", () => {
      expect(quotedScope.call(quoter, "o'brien")).toMatchObject({ name: "'o''brien'" });
    });

    it("maps BASE TABLE to table", () => {
      expect(quotedScope.call(quoter, undefined, { type: "BASE TABLE" })).toMatchObject({
        type: "'table'",
      });
    });

    it("maps VIEW to view", () => {
      expect(quotedScope.call(quoter, undefined, { type: "VIEW" })).toMatchObject({
        type: "'view'",
      });
    });
  });

  describe("assertValidDeferrable", () => {
    it("accepts null, undefined, false (Ruby nil/false)", () => {
      expect(() => assertValidDeferrable(false)).not.toThrow();
      expect(() => assertValidDeferrable(null)).not.toThrow();
      expect(() => assertValidDeferrable(undefined)).not.toThrow();
    });

    it("accepts 'immediate' and 'deferred'", () => {
      expect(() => assertValidDeferrable("immediate")).not.toThrow();
      expect(() => assertValidDeferrable("deferred")).not.toThrow();
    });

    it("throws for empty string (truthy in Ruby, rejected by symbol check)", () => {
      expect(() => assertValidDeferrable("")).toThrow();
    });

    it("throws for 0 (truthy in Ruby, rejected by symbol check)", () => {
      expect(() => assertValidDeferrable(0)).toThrow();
    });

    it("renders the rejected value with inspect", () => {
      expect(() => assertValidDeferrable({ foo: "immediate" })).toThrow(
        'deferrable must be `:immediate` or `:deferred`, got: `{"foo"=>"immediate"}`',
      );
    });

    it("throws for invalid string", () => {
      expect(() => assertValidDeferrable("exclusive")).toThrow();
    });
  });

  describe("extractGeneratedType", () => {
    it("returns 'virtual' for hidden=2", () => {
      expect(extractGeneratedType({ hidden: 2 })).toBe("virtual");
    });

    it("returns 'stored' for hidden=3", () => {
      expect(extractGeneratedType({ hidden: 3 })).toBe("stored");
    });

    it("returns undefined for hidden=0", () => {
      expect(extractGeneratedType({ hidden: 0 })).toBeUndefined();
    });
  });

  describe("newColumnFromField", () => {
    function makeAdapter(sqlType = "varchar") {
      return {
        fetchTypeMetadata: (t: string) =>
          new SqlTypeMetadata({ sqlType: t, type: t.toLowerCase() }),
        extractValueFromDefault: _extractValueFromDefault,
        extractDefaultFunction: SQLite3Adapter.prototype.extractDefaultFunction,
        hasDefaultFunction: SQLite3Adapter.prototype.hasDefaultFunction,
        lookupCastType: () => null,
      } as any;
    }

    const defs = [{ pk: 0 }, { pk: 0 }];

    it("constructs a Column with name and nullability", () => {
      const field = { name: "title", type: "varchar", notnull: 0, dflt_value: null, pk: 0 };
      const col = newColumnFromField.call(makeAdapter(), "posts", field, defs);
      expect(col).toBeInstanceOf(Column);
      expect(col.name).toBe("title");
      expect(col.null).toBe(true);
    });

    it("respects notnull=1", () => {
      const field = { name: "title", type: "varchar", notnull: 1, dflt_value: null, pk: 0 };
      const col = newColumnFromField.call(makeAdapter(), "posts", field, defs);
      expect(col.null).toBe(false);
    });

    it("extracts string defaults", () => {
      const field = { name: "status", type: "varchar", notnull: 0, dflt_value: "'active'", pk: 0 };
      const col = newColumnFromField.call(makeAdapter(), "posts", field, defs);
      expect(col.default).toBe("active");
    });

    it("sets defaultFunction for CURRENT_TIMESTAMP", () => {
      const field = {
        name: "created_at",
        type: "datetime",
        notnull: 0,
        dflt_value: "CURRENT_TIMESTAMP",
        pk: 0,
        hidden: 0,
      };
      const col = newColumnFromField.call(makeAdapter("datetime"), "posts", field, defs);
      expect(col.defaultFunction).toBe("CURRENT_TIMESTAMP");
    });

    it("marks generated virtual columns", () => {
      const field = {
        name: "full_name",
        type: "varchar",
        notnull: 0,
        dflt_value: null,
        pk: 0,
        hidden: 2,
      };
      const col = newColumnFromField.call(makeAdapter(), "posts", field, defs);
      expect(col.isVirtual()).toBe(true);
    });

    it("marks generated stored columns", () => {
      const field = {
        name: "stored_full_name",
        type: "varchar",
        notnull: 0,
        dflt_value: null,
        pk: 0,
        hidden: 3,
      };
      const col = newColumnFromField.call(makeAdapter(), "posts", field, defs);
      expect(col.isVirtualStored()).toBe(true);
    });

    it("marks INTEGER PK as rowid", () => {
      const field = { name: "id", type: "INTEGER", notnull: 1, dflt_value: null, pk: 1 };
      const singlePkDefs = [{ pk: 1 }];
      const col = newColumnFromField.call(makeAdapter("INTEGER"), "posts", field, singlePkDefs);
      expect(col.rowid).toBe(true);
    });
  });
});
