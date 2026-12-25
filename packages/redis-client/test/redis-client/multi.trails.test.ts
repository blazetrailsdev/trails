import { RedisClient } from "@blazetrails/redis-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientTest, tcpConfig } from "../support/client-test-helper.js";

describe("RedisClient#multi", () => {
  const t = new ClientTest((overrides) =>
    RedisClient.config({ ...tcpConfig(), ...overrides }).newClient(),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  it("watches a single String key whole", async () => {
    const call = vi.spyOn(t.redis as RedisClient, "call");
    await (t.redis as RedisClient).multi({ watch: "mykey" }, (transaction) =>
      transaction.call("PING"),
    );
    expect(call).toHaveBeenCalledWith("WATCH", "mykey");
  });
});
