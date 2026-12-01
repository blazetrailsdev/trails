import { describe, expect, it } from "vitest";
import { Callbacks, type Extended } from "@blazetrails/activesupport";
import { AbstractAdapter } from "../../../lib/connection-adapters/abstract-adapter.js";
import { ConnectionPool } from "../../../lib/connection-adapters/abstract/connection-pool.js";
import { ConnectionDescriptor } from "../../../lib/connection-adapters/abstract/connection-handler.js";
import { PoolConfig } from "../../../lib/connection-adapters/pool-config.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { rawTestAdapterConfiguration } from "../../support/test-adapter.js";

function makePool(): ConnectionPool {
  const dbConfig = new HashConfig("test", "primary", {
    ...rawTestAdapterConfiguration(),
    pool: 1,
    reapingFrequency: null,
  });
  return new ConnectionPool(
    new PoolConfig(new ConnectionDescriptor("primary"), dbConfig, "writing", "default"),
  );
}

describe("console_sandbox (trails)", () => {
  it("opens a non-joinable transaction on every checkout, so the console rolls back on exit", async () => {
    await import("../../../lib/trailties/console-sandbox.js");
    const pool = makePool();
    try {
      const conn = await pool.checkout();
      expect(conn.isTransactionOpen()).toBe(true);
      expect(conn.currentTransaction().joinable).toBe(false);
    } finally {
      await pool.disconnectBang();
      (AbstractAdapter as unknown as Extended<typeof Callbacks.ClassMethods>).resetCallbacks(
        "checkout",
      );
    }
  });
});
