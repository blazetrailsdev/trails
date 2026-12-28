import { afterAll, describe, expect, it } from "vitest";
import { AbstractAdapter } from "../../../lib/connection-adapters/abstract-adapter.js";
import { ConnectionPool } from "../../../lib/connection-adapters/abstract/connection-pool.js";
import { ConnectionDescriptor } from "../../../lib/connection-adapters/abstract/connection-handler.js";
import { PoolConfig } from "../../../lib/connection-adapters/pool-config.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { Base } from "../../../lib/base.js";

function makePool(): ConnectionPool {
  const config = Base.connectionPool().dbConfig;
  const dbConfig = new HashConfig(config.envName, config.name, {
    ...config.configurationHash,
    pool: 1,
    reapingFrequency: null,
  });
  return new ConnectionPool(
    new PoolConfig(new ConnectionDescriptor("primary"), dbConfig, "writing", "default"),
  );
}

describe("console_sandbox (trails)", () => {
  afterAll(() => {
    AbstractAdapter.resetCallbacks("checkout");
  });

  it("opens a non-joinable transaction on every checkout, so the console rolls back on exit", async () => {
    await import("../../../lib/trailties/console-sandbox.js");
    const pool = makePool();
    try {
      const conn = await pool.checkout();
      expect(conn.isTransactionOpen()).toBe(true);
      expect(conn.currentTransaction().joinable).toBe(false);
    } finally {
      await pool.disconnectBang();
    }
  });
});
