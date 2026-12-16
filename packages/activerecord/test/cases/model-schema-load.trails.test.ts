import { describe, it, expect, beforeEach } from "vitest";
import { ValueType } from "@blazetrails/activemodel";
import { Base } from "../../lib/base.js";
import { loadSchemaFromAdapter } from "../../lib/model-schema.js";
import { defaultValue } from "../../lib/type.js";
import { ConnectionNotEstablished } from "../../lib/errors.js";
import { Column } from "../../lib/connection-adapters/column.js";
import { SchemaCache } from "../../lib/connection-adapters/schema-cache.js";
import { adapterDouble, establishConnectionTo } from "../support/adapter-double.js";
import { fixtures } from "../support/use-fixtures.js";

class UuidType extends ValueType {
  override type(): string {
    return "uuid";
  }
}

class JsonbType extends ValueType {
  override type(): string {
    return "jsonb";
  }
}

function makeAdapter(
  columns: Record<string, { sqlType: string; default?: unknown }>,
  typeByColumn: Record<string, ValueType>,
): unknown {
  const hash: Record<string, unknown> = Object.fromEntries(
    Object.entries(columns).map(([name, column]) => [
      name,
      {
        ...column,
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType(column.sqlType),
      },
    ]),
  );
  const cache = {
    dataSourceExists: async () => true,
    columnsHash: async () => hash,
    primaryKeys: async () => null,
    getCachedColumnsHash: () => hash,
    getCachedPrimaryKeys: () => undefined,
    getCachedDataSourceExists: () => undefined,
    isCached: () => true,
  };
  return adapterDouble({
    schemaCache: cache,
    lookupCastType(sqlType: string) {
      return typeByColumn[sqlType] ?? defaultValue();
    },
  });
}

describe("loadSchemaFromAdapter", () => {
  fixtures({}, { useTransactionalTests: false });
  let Model: typeof Base;

  beforeEach(() => {
    class Post extends Base {
      static override tableName = "posts";
    }
    Model = Post;
  });

  it("registers schema-sourced attribute definitions from cached columns", async () => {
    const adapter = makeAdapter(
      {
        guid: { sqlType: "uuid" },
        payload: { sqlType: "jsonb", default: null },
      },
      { uuid: new UuidType(), jsonb: new JsonbType() },
    );
    await establishConnectionTo(Model, adapter as never);

    await loadSchemaFromAdapter.call(Model);

    expect(Model.typeForAttribute("guid").type()).toBe("uuid");
    expect(Model.typeForAttribute("payload").type()).toBe("jsonb");
  });

  it("does not overwrite user-declared attributes", async () => {
    Model.attribute("guid", "string");
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Model, adapter as never);

    await loadSchemaFromAdapter.call(Model);

    expect(Model.typeForAttribute("guid").type()).toBe("string");
  });

  it("is a no-op for abstract classes", async () => {
    (Model as unknown as { _abstractClass: boolean })._abstractClass = true;
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Model, adapter as never);

    await loadSchemaFromAdapter.call(Model);

    expect((Model as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBeFalsy();
  });

  it("reflects on a concrete subclass of an abstract parent", async () => {
    class ApplicationRecord extends Base {
      static {
        this.abstractClass = true;
      }
    }
    class Post extends ApplicationRecord {
      static override tableName = "posts";
    }
    expect(Object.hasOwn(Post, "_abstractClass")).toBe(false);
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Post, adapter as never);

    await loadSchemaFromAdapter.call(Post);

    expect(Object.keys((Post as typeof Base).columnsHash())).toContain("guid");
  });

  it("loads columns on a later loadSchema once the table exists", async () => {
    let exists = false;
    let warms = 0;
    const hash = {
      guid: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("uuid"),
        sqlType: "uuid",
        name: "guid",
        default: null,
      },
    };
    const cache = {
      dataSourceExists: async () => {
        warms += 1;
        return exists;
      },
      columnsHash: async () => hash,
      primaryKeys: async () => null,
      getCachedColumnsHash: () => (exists ? hash : undefined),
      getCachedPrimaryKeys: () => undefined,
      getCachedDataSourceExists: () => undefined,
      isCached: () => exists,
    };
    const adapter = adapterDouble({
      schemaCache: cache,
      lookupCastType: () => new UuidType(),
    });
    await establishConnectionTo(Model, adapter);

    await Promise.all([Model.loadSchema(), Model.loadSchema()]);
    expect(warms).toBe(1);
    expect((Model as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBeFalsy();

    exists = true;
    await Model.loadSchema();
    expect((Model as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBe(true);
    expect(Object.keys(Model.columnsHash())).toContain("guid");
  });

  it("is a no-op when data source does not exist (explicit false)", async () => {
    const cache = {
      dataSourceExists: async () => false,
      columnsHash: async () => ({
        guid: {
          fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
            c.lookupCastType("uuid"),
          sqlType: "uuid",
        },
      }),
      primaryKeys: async () => null,
    };
    const adapter = adapterDouble({
      schemaCache: cache,
      lookupCastType: () => new UuidType(),
    });
    await establishConnectionTo(Model, adapter);

    await loadSchemaFromAdapter.call(Model);

    expect((Model as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBeFalsy();
  });

  it("falls through when dataSourceExists returns undefined (probe not implemented)", async () => {
    const cache = {
      dataSourceExists: async () => undefined,
      columnsHash: async () => ({
        guid: {
          fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
            c.lookupCastType("uuid"),
          sqlType: "uuid",
        },
      }),
      primaryKeys: async () => null,
      getCachedColumnsHash: () => ({
        guid: {
          fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
            c.lookupCastType("uuid"),
          sqlType: "uuid",
        },
      }),
      getCachedPrimaryKeys: () => undefined,
      getCachedDataSourceExists: () => undefined,
    };
    const adapter = adapterDouble({
      schemaCache: cache,
      lookupCastType: () => new UuidType(),
    });
    await establishConnectionTo(Model, adapter);

    await loadSchemaFromAdapter.call(Model);

    expect((Model as unknown as { _schemaLoaded?: boolean })._schemaLoaded).toBe(true);
  });

  it("falls back to ValueType when adapter has no cast type", async () => {
    const mysteryHash = {
      mystery: {
        fetchCastType: (c: { lookupCastType(sqlType: string | null): unknown }) =>
          c.lookupCastType("weird"),
        sqlType: "weird",
      },
    };
    const cache = {
      dataSourceExists: async () => true,
      columnsHash: async () => mysteryHash,
      primaryKeys: async () => null,
      getCachedColumnsHash: () => mysteryHash,
      getCachedPrimaryKeys: () => undefined,
      getCachedDataSourceExists: () => undefined,
    };
    const adapter = adapterDouble({
      schemaCache: cache,
      lookupCastType: () => defaultValue(),
    });
    await establishConnectionTo(Model, adapter);

    await loadSchemaFromAdapter.call(Model);

    expect(Model.typeForAttribute("mystery")).toBeInstanceOf(ValueType);
  });

  it("invalidates the _attributesBuilder cache", async () => {
    (Model as unknown as { _attributesBuilder?: unknown })._attributesBuilder = {
      stale: true,
    };
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Model, adapter as never);

    await loadSchemaFromAdapter.call(Model);

    expect(
      (Model as unknown as { _attributesBuilder: unknown })._attributesBuilder,
    ).toBeUndefined();
  });
});

describe("loadSchemaFromAdapter integration details", () => {
  fixtures({}, { useTransactionalTests: false });
  it("defines prototype accessors so record.column works", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Post, adapter as never);
    await Post.loadSchema();

    const rec = new Post();
    rec.writeAttribute("guid", "abc-123");
    expect((rec as unknown as { guid: string }).guid).toBe("abc-123");
  });

  it("skips columns listed in _ignoredColumns (and removes their accessors)", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    (Post as unknown as { _ignoredColumns: string[] })._ignoredColumns = ["secret"];
    Object.defineProperty(Post.prototype, "secret", {
      get() {
        return "leaked";
      },
      configurable: true,
    });

    const adapter = makeAdapter(
      { guid: { sqlType: "uuid" }, secret: { sqlType: "uuid" } },
      { uuid: new UuidType() },
    );
    await establishConnectionTo(Post, adapter as never);
    await Post.loadSchema();

    expect(Object.keys(Post.columnsHash())).not.toContain("secret");
    expect(Object.getOwnPropertyDescriptor(Post.prototype, "secret")).toBeDefined();
    expect(Object.keys(Post.columnsHash())).toContain("guid");
  });

  it("preserves user-declared defs for ignoredColumns (only strips accessor)", async () => {
    class Post extends Base {
      static override tableName = "posts";
      static {
        this.attribute("age", "integer");
      }
    }
    (Post as unknown as { _ignoredColumns: string[] })._ignoredColumns = ["age"];

    const adapter = makeAdapter({ age: { sqlType: "integer" } }, { integer: new UuidType() });
    await establishConnectionTo(Post, adapter as never);
    await Post.loadSchema();

    expect(Post.typeForAttribute("age").type()).toBe("integer");
    expect(Object.getOwnPropertyDescriptor(Post.prototype, "age")).toBeUndefined();
  });

  it("invalidates _columnsHash and _columns after reflection", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    (Post as unknown as { _columnsHash: unknown })._columnsHash = { stale: true };
    (Post as unknown as { _columns: unknown })._columns = ["stale"];

    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Post, adapter as never);
    await Post.loadSchema();

    const columnsHash = (Post as unknown as { _columnsHash: Record<string, unknown> })._columnsHash;
    expect(Object.keys(columnsHash)).toEqual(["guid"]);
    expect((Post as unknown as { _columns: unknown })._columns).toBeUndefined();
  });

  it("does not shadow Base.prototype.id when reflecting an id column", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    const adapter = makeAdapter({ id: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Post, adapter as never);
    await Post.loadSchema();

    expect(Object.getOwnPropertyDescriptor(Post.prototype, "id")).toBeUndefined();

    const rec = new Post();
    rec.writeAttribute("id", "abc-123");
    expect((rec as unknown as { id: string }).id).toBe("abc-123");
  });

  it("discards the load if the adapter is swapped mid-flight (race guard)", async () => {
    let resolveColumns: (v: Record<string, unknown>) => void = () => {};
    const columnsPromise = new Promise<Record<string, unknown>>((r) => {
      resolveColumns = r;
    });
    const firstCache = {
      dataSourceExists: async () => true,
      columnsHash: () => columnsPromise,
      primaryKeys: async () => null,
    };
    const firstAdapter = {
      schemaCache: firstCache,
      lookupCastType: () => new UuidType(),
    };
    const secondAdapter = makeAdapter({}, {});
    const host = {
      adapter: firstAdapter,
      tableName: "posts",
      isAbstractClass: () => false,
      prototype: {},
      connectionPool: () => ({
        activeConnection: host.adapter,
        withConnectionSync: (block: (connection: unknown) => unknown) => block(host.adapter),
      }),
    };

    const inflight = (loadSchemaFromAdapter as any).call(host);

    host.adapter = secondAdapter as typeof host.adapter;
    resolveColumns({ guid: { sqlType: "uuid" } });
    await inflight;

    expect(Object.hasOwn(host, "_schemaLoaded")).toBe(false);
    expect(Object.hasOwn(host, "_columnsHash")).toBe(false);
  });
});

describe("a schema cache loaded from a dump", () => {
  fixtures({}, { useTransactionalTests: false });
  function dumpLoadedCache(): SchemaCache {
    const dumped = new SchemaCache();
    dumped.setColumns("posts", [new Column("guid", null, null)]);
    (dumped as unknown as { _primaryKeys: Map<string, string> })._primaryKeys.set("posts", "guid");
    const cache = new SchemaCache();
    cache.marshalLoad(dumped.marshalDump());
    return cache;
  }

  it("raises the connection error when the type map is unset and verify! fails", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    const adapter = adapterDouble({
      typeMap: null,
      lookupCastType(this: { typeMap: { lookup(sqlType: string): ValueType } }, sqlType: string) {
        return this.typeMap.lookup(sqlType);
      },
      async verifyBang(): Promise<void> {
        throw new ConnectionNotEstablished("connection refused");
      },
    });
    await establishConnectionTo(Post, adapter);
    Post.connectionPool().schemaReflection.loadedCache = dumpLoadedCache();

    await expect(Post.loadSchema()).rejects.toThrow(ConnectionNotEstablished);
  });

  it("verifies before load_schema! so the lookup reads the warmed type map", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    const adapter = adapterDouble({
      typeMap: null as { lookup(): ValueType } | null,
      lookupCastType(this: { typeMap: { lookup(sqlType: string): ValueType } }, sqlType: string) {
        return this.typeMap.lookup(sqlType);
      },
      async verifyBang(): Promise<void> {
        this.typeMap = { lookup: () => new UuidType() };
      },
    });
    await establishConnectionTo(Post, adapter);
    Post.connectionPool().schemaReflection.loadedCache = dumpLoadedCache();

    await Post.loadSchema();

    expect(Post.typeForAttribute("guid").type()).toBe("uuid");
  });
});

describe("set adapter auto-loads schema", () => {
  fixtures({}, { useTransactionalTests: false });
  it("awaiting Base.loadSchema() populates schema-sourced defs end-to-end", async () => {
    class Post extends Base {
      static override tableName = "posts";
    }
    const adapter = makeAdapter({ guid: { sqlType: "uuid" } }, { uuid: new UuidType() });
    await establishConnectionTo(Post, adapter as never);

    await Post.loadSchema();

    expect(Post.typeForAttribute("guid").type()).toBe("uuid");
  });
});

describe("ModelSchema.load_schema monitor waiter (trails)", () => {
  fixtures(["topics"]);

  it("a waiter on a schema load that raised loads the schema itself", async () => {
    class Topic extends Base {
      static override tableName = "topics";
    }
    const held = Promise.reject(new ConnectionNotEstablished("the holder's checkout raised"));
    (Topic as unknown as { _schemaLoadPromise: Promise<void> })._schemaLoadPromise = held;
    await Topic.loadSchema();
    expect(Object.keys(Topic.columnsHash())).toContain("title");
  });
});
