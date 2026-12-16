import { describe, it, expect } from "vitest";
import { ValueType } from "@blazetrails/activemodel";
import { Base } from "../../lib/base.js";
import { adapterDouble, establishConnectionTo } from "../support/adapter-double.js";
import { defaultValue } from "../../lib/type.js";
import { fixtures } from "../support/use-fixtures.js";
import { Bulb } from "../models/bulb.js";

class DoublingType extends ValueType {
  override type(): string {
    return "doubling";
  }
  override deserialize(value: unknown): unknown {
    return typeof value === "string" ? value + value : value;
  }
}

function makeAdapter(columns: Record<string, unknown>): unknown {
  const cache = {
    isCached: () => true,
    getCachedColumnsHash: () => columns,
    getCachedPrimaryKeys: () => undefined,
    getCachedDataSourceExists: () => undefined,
    dataSourceExists: async () => true,
    columnsHash: async () => columns,
    primaryKeys: async () => null,
  };
  return adapterDouble({
    schemaCache: cache,
    lookupCastType(sqlType: string) {
      return sqlType === "doubling" ? new DoublingType() : defaultValue();
    },
  });
}

describe("_instantiate routes row values through adapter-resolved types", () => {
  fixtures({}, { useTransactionalTests: false });
  it("applies the schema-reflected cast type's deserialize on hydration", async () => {
    class Widget extends Base {
      static override tableName = "widgets";
    }
    const cols = {
      payload: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("doubling"),
        sqlType: "doubling",
        name: "payload",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(cols) as never);

    const rec = Widget.instantiate({ payload: "ab" });

    expect((rec as unknown as { payload: string }).payload).toBe("abab");
  });

  it("falls back to ValueType when adapter has no cast for the column", async () => {
    class Widget extends Base {
      static override tableName = "widgets";
    }
    const cols = {
      blob: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("unknown"),
        sqlType: "unknown",
        name: "blob",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(cols) as never);

    const rec = Widget.instantiate({ blob: "raw" });

    expect((rec as unknown as { blob: string }).blob).toBe("raw");
  });

  it("picks up a new adapter's types after an adapter swap", async () => {
    class Widget extends Base {
      static override tableName = "widgets";
    }
    const colsA = {
      payload: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("unknown"),
        sqlType: "unknown",
        name: "payload",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(colsA) as never);
    await Widget.loadSchema();

    expect(Widget.typeForAttribute("payload").type()).toBeUndefined();

    const colsB = {
      payload: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("doubling"),
        sqlType: "doubling",
        name: "payload",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(colsB) as never);
    await Widget.loadSchema();

    expect(Widget.typeForAttribute("payload").type()).toBe("doubling");
  });

  it("drops stale schema-sourced columns on adapter swap", async () => {
    class Widget extends Base {
      static override tableName = "widgets";
    }
    const colsA = {
      payload: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("doubling"),
        sqlType: "doubling",
        name: "payload",
        default: null,
      },
      removed: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("doubling"),
        sqlType: "doubling",
        name: "removed",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(colsA) as never);
    await Widget.loadSchema();
    expect(Object.keys(Widget.columnsHash())).toContain("removed");

    const colsB = {
      payload: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("doubling"),
        sqlType: "doubling",
        name: "payload",
        default: null,
      },
    };
    await establishConnectionTo(Widget, makeAdapter(colsB) as never);
    await Widget.loadSchema();

    expect(Object.keys(Widget.columnsHash())).not.toContain("removed");
    expect(Object.getOwnPropertyDescriptor(Widget.prototype, "removed")).toBeUndefined();
  });
});

describe("instantiate on a class whose schema is not loaded yet", () => {
  fixtures(["bulbs"]);

  it("keeps the schema-reflected primary key's default attribute", async () => {
    await Bulb.ensureSchemaLoaded();
    class ColdBulb extends Base {
      static override tableName = "bulbs";
    }

    const rec = ColdBulb.instantiate({ name: "raw" });

    expect(ColdBulb.primaryKey).toBe("ID");
    expect(rec.hasAttribute("ID")).toBe(true);
    expect(rec.hasAttribute("name")).toBe(true);
    expect(rec.hasAttribute("color")).toBe(false);
  });
});
