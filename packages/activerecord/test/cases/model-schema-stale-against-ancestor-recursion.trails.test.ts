import { describe, it, expect } from "vitest";
import { Base } from "../../lib/base.js";
import { adapterDouble, establishConnectionTo } from "../support/adapter-double.js";
import { loadSchema, reloadSchemaFromCache } from "../../lib/model-schema.js";
import { defaultValue } from "../../lib/type.js";

type Cols = Record<
  string,
  {
    fetchCastType(c: { lookupCastType(sqlType: string | null): unknown }): unknown;
    sqlType: string;
    name: string;
    default: null;
  }
>;

function col(name: string): Cols[string] {
  return {
    fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
      c.lookupCastType("varchar"),
    sqlType: "varchar",
    name,
    default: null,
  };
}

const columns: Cols = { id: col("id"), title: col("title") };

function makeAdapter(): unknown {
  return adapterDouble({
    schemaCache: {
      isCached: () => true,
      getCachedColumnsHash: () => undefined,
      dataSourceExists: async () => true,
      columnsHash: async () => columns,
    },
    lookupCastType: () => defaultValue(),
  });
}

describe("loadSchema — subclass left stale by an ancestor invalidation", () => {
  it("settles the load instead of re-entering it until the stack overflows", async () => {
    class Topic extends Base {
      static {
        this.tableName = "topics";
        this.attribute("id", "integer");
        this.attribute("title", "string");
      }
    }
    await establishConnectionTo(Topic, makeAdapter() as never);

    reloadSchemaFromCache.call(Base);

    expect(() => loadSchema.call(Topic as never)).not.toThrow();
    expect(Topic.columnsHash()).toEqual({});
    expect((Topic as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBe(false);
  });
});
