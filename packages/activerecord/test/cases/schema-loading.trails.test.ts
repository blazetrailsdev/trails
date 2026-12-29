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

  it("Base.loadSchema holds the verified connection while it loads a column with no cast type", async () => {
    await self().withTemporaryConnectionPool(async () => {
      const klass = class extends Base {};
      klass.tableName = "tasks";
      const pool = klass.connectionPool();
      if (inMemoryDb()) {
        await pool.withConnection((connection) =>
          connection.createTable("tasks", {}, (t) => {
            t.datetime("starting");
          }),
        );
      }
      const { columnsHash } = pool.schemaCache;
      pool.schemaCache.columnsHash = async function (tableName) {
        const columns = await columnsHash.call(this, tableName);
        return Object.fromEntries(
          Object.entries(columns).map(([name, column]) => [
            name,
            Object.create(column, { castType: { value: null } }),
          ]),
        );
      };
      pool.releaseConnection();
      klass.reloadSchemaFromCache();

      let leased: unknown;
      const resetPrimaryKey = klass.resetPrimaryKey;
      klass.resetPrimaryKey = function (this: ThisParameterType<typeof resetPrimaryKey>) {
        leased = pool.activeConnection;
        return resetPrimaryKey.call(this);
      };
      await klass.loadSchema();
      expect(leased).toBeTruthy();
    });
  });
});
