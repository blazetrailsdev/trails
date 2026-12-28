import { describe, expect, test } from "vitest";
import { Base } from "../../lib/base.js";
import { HashConfig } from "../../lib/database-configurations/hash-config.js";
import { PoolConfig } from "../../lib/connection-adapters/pool-config.js";
import { ConnectionPool } from "../../lib/connection-adapters/abstract/connection-pool.js";
import { currentAdapter, inMemoryDb } from "../support/adapter-helper.js";

describe("ambientPoolConfiguration", () => {
  test.skipIf(inMemoryDb())("newRawTestAdapter opens the database Base rides", async () => {
    const config = Base.connectionPool().dbConfig;
    const dbConfig = new HashConfig(config.envName, config.name, {
      ...config.configurationHash,
      pool: 1,
    });
    const pool = new ConnectionPool(new PoolConfig(Base, dbConfig, "writing", "default"));
    const adapter = await pool.leaseConnection();
    try {
      expect(await adapter.tableExists("posts")).toBe(true);
    } finally {
      pool.releaseConnection();
      await pool.disconnectBang();
    }
  });

  test.skipIf(!currentAdapter("SQLite3Adapter"))(
    "newRawTestAdapter opens sqlite with the ambient strict setting",
    async () => {
      const config = Base.connectionPool().dbConfig;
      const dbConfig = new HashConfig(config.envName, config.name, {
        ...config.configurationHash,
        pool: 1,
      });
      const pool = new ConnectionPool(new PoolConfig(Base, dbConfig, "writing", "default"));
      const adapter = await pool.leaseConnection();
      try {
        expect(
          Boolean((adapter as unknown as { _config: { strict?: unknown } })._config.strict),
        ).toBe(Boolean(config.configurationHash.strict));
      } finally {
        pool.releaseConnection();
        await pool.disconnectBang();
      }
    },
  );
});
