import {
  ConnectionError,
  DeadlineExceededError,
  type Pooled,
  RedisClient,
} from "@blazetrails/redis-client";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RedisClientTests } from "../shared/redis-client-tests.js";
import { ClientTest, tcpConfig, assertRaises } from "../support/client-test-helper.js";

function checkout(pool: Pooled): Promise<unknown> {
  return new Promise((resolve) => {
    void new Thread(() => pool.with((client) => new Promise(() => resolve(client))));
  });
}

describe("RedisPooledClientTest", () => {
  const t = new ClientTest((overrides) =>
    RedisClient.config({ ...tcpConfig(), ...overrides }).newPool(),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  RedisClientTests(t);

  it("checkout timeout", async () => {
    const pool = RedisClient.config({ ...tcpConfig() }).newPool({ size: 1, timeout: 0.01 });
    await checkout(pool);

    const error = await assertRaises([ConnectionError], {}, () => pool.with(() => null));
    expect(error.message).toContain("Couldn't checkout a connection in time: Waited 0.01 sec");
  });

  it("deadline caps the checkout", async () => {
    const pool = RedisClient.config({ ...tcpConfig() }).newPool({ size: 1, timeout: 5 });
    await checkout(pool);

    const start = RedisClient.now();
    await expect(pool.with({ deadline: 0.1 }, () => null)).rejects.toThrow(DeadlineExceededError);
    expect(RedisClient.now() - start).toBeLessThan(1);
  });

  it("deadline includes the checkout wait", async () => {
    const pool = RedisClient.config({ ...tcpConfig(), timeout: 5 }).newPool({
      size: 1,
      timeout: 5,
    });
    const holder = new Thread(() => pool.with(() => sleep(300)));
    try {
      await sleep(50);

      const start = RedisClient.now();
      await pool.with({ deadline: 0.4 }, async (client) => {
        await expect(client.call("BLPOP", "pooled-deadline-list", "1")).rejects.toThrow(
          DeadlineExceededError,
        );
      });
      expect(RedisClient.now() - start).toBeLessThan(0.55);
    } finally {
      await holder.join();
      await pool.close();
    }
  });
});
