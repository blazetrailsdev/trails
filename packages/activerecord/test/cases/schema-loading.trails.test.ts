import { describe, expect, it } from "vitest";
import { Base } from "../../lib/index.js";
import { loadSchema } from "../../lib/model-schema.js";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";

describe("SchemaLoadingTest (trails)", () => {
  const { self } = fixtures([]);

  it("load_schema with a loaded schema cache reads the cached columns", async () => {
    await self().withTemporaryConnectionPool(async () => {
      if (inMemoryDb()) {
        await Base.connectionPool().withConnection(async (connection) => {
          await connection.createTable("tasks", {}, (t) => {
            t.datetime("starting");
            t.datetime("ending");
          });
        });
      }

      const klass = class extends Base {};
      klass.tableName = "tasks";

      klass.connectionPool().schemaCache.clearBang();
      await klass.connectionPool().schemaCache.loadBang();
      await klass.connectionPool().schemaCache.add("tasks");
      await klass.connectionPool().disconnectBang();
      klass.reloadSchemaFromCache();

      await assertNoQueries({ includeSchema: true }, () => {
        loadSchema.call(klass);
      });
      expect(klass.columnNames()).toEqual(expect.arrayContaining(["starting", "ending"]));
    });
  });

  it("Base.loadSchema with a loaded schema cache runs no query", async () => {
    await self().withTemporaryConnectionPool(async () => {
      if (inMemoryDb()) {
        await Base.connectionPool().withConnection(async (connection) => {
          await connection.createTable("tasks", {}, (t) => {
            t.datetime("starting");
            t.datetime("ending");
          });
        });
      }

      const klass = class extends Base {};
      klass.tableName = "tasks";

      await klass.connectionPool().schemaCache.loadBang();
      await klass.connectionPool().schemaCache.add("tasks");
      await klass.connectionPool().disconnectBang();
      klass.reloadSchemaFromCache();

      await assertNoQueries({ includeSchema: true }, async () => {
        await klass.loadSchema();
      });
      expect(klass.columnNames()).toEqual(expect.arrayContaining(["starting", "ending"]));
    });
  });
});
