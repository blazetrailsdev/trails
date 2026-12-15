import { describe, it, expect } from "vitest";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { ConnectionPool } from "../../../../../lib/connection-adapters/abstract/connection-pool.js";
import { PoolConfig } from "../../../../../lib/connection-adapters/pool-config.js";
import { ConnectionDescriptor } from "../../../../../lib/connection-adapters/abstract/connection-handler.js";
import { HashConfig } from "../../../../../lib/database-configurations/hash-config.js";
import { Thread } from "@blazetrails/ruby-compat/thread";

describe("execution context per IsolatedExecutionState.run", () => {
  it("gives concurrent runs distinct leases and leaves top-level code on the root context", async () => {
    const dbConfig = new HashConfig("test", "primary", { adapter: "abstract" });
    const pool = new ConnectionPool(new PoolConfig(new ConnectionDescriptor("primary"), dbConfig));
    const lease = () => (pool as unknown as { connectionLease(): object }).connectionLease();

    const [a, b] = await Promise.all([
      new Thread(async () => {
        await Promise.resolve();
        return lease();
      }).value(),
      new Thread(async () => lease()).value(),
    ]);

    expect(a).not.toBe(b);
    expect(Thread.current().id).toBe(0);
    expect(lease()).not.toBe(a);
    expect(lease()).toBe(lease());
  });

  it("carries the caller's scoped state into the new thread", () => {
    IsolatedExecutionState.set("scoped_key", "scoped");
    const other = Thread.current();
    const seen = new Thread(() => {
      return IsolatedExecutionState.shareWith(other, () =>
        IsolatedExecutionState.get("scoped_key"),
      );
    }).value();
    expect(seen).toBe("scoped");
  });
});
