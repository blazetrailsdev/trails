import { describe, it } from "vitest";
import { Concern } from "@blazetrails/activesupport";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import { extend, include, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Base } from "../../lib/index.js";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";

type SchemaLoadCounted = typeof Base & { loadSchemaCalls?: number };

const SchemaLoadCounter = {
  ClassMethods: {
    loadSchemaBang(this: SchemaLoadCounted) {
      this.loadSchemaCalls ??= 0;
      this.loadSchemaCalls += 1;
      return rbCallSuper(this, SchemaLoadCounter.ClassMethods.loadSchemaBang);
    },
  },
};
extend(SchemaLoadCounter, Concern);

describe("SchemaLoadingTest", () => {
  const { self } = fixtures([]);

  it("basic model is loaded once", () => {
    const klass = defineModel();
    new klass();
    assertEqual(1, klass.loadSchemaCalls);
  });

  it("model with custom lock is loaded once", () => {
    const klass = defineModel((c) => {
      c.tableName = "lock_without_defaults_cust";
      c.lockingColumn = "custom_lock_version";
    });
    new klass();
    assertEqual(1, klass.loadSchemaCalls);
  });

  it("model with changed custom lock is loaded twice", () => {
    const klass = defineModel((c) => {
      c.tableName = "lock_without_defaults_cust";
    });
    new klass();
    klass.lockingColumn = "custom_lock_version";
    new klass();
    assertEqual(2, klass.loadSchemaCalls);
  });

  // BLOCKED: activerecord-load-schema-skips-connection-on-cache-hit
  it.skip("schema loading doesnt query when schema cache is loaded", async () => {
    await self().withTemporaryConnectionPool(async () => {
      if (inMemoryDb()) {
        await Base.connectionPool().withConnection(async (connection) => {
          await connection.createTable("tasks", {}, (t) => {
            t.datetime("starting");
            t.datetime("ending");
          });
        });
      }

      const klass = defineModel((c) => {
        c.tableName = "tasks";
      });

      await klass.connectionPool().schemaCache.loadBang();
      await klass.connectionPool().schemaCache.add("tasks");
      await klass.connectionPool().disconnectBang();
      klass.reloadSchemaFromCache();

      await assertNoQueries({ includeSchema: true }, async () => {
        await klass.loadSchema();
      });
      assertEqual(1, klass.loadSchemaCalls);
    });
  });

  function defineModel(block?: (klass: SchemaLoadCounted) => void): SchemaLoadCounted {
    const klass: SchemaLoadCounted = class extends Base {};
    include(klass, SchemaLoadCounter);
    klass.tableName = "lock_without_defaults";
    if (block) block(klass);
    return klass;
  }
});
