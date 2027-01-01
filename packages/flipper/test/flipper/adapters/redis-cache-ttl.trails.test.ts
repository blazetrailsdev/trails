import { Duration } from "@blazetrails/activesupport";
import type { Redis } from "@blazetrails/redis";
import { expect, it, vi } from "vitest";
import { RedisCache } from "../../../lib/adapters/redis-cache.js";
import { Flipper } from "../../../lib/flipper.js";

it("writes without an expiry when the ttl is a zero Duration", async () => {
  const client = { get: vi.fn(async () => null), set: vi.fn(), setex: vi.fn() };
  const adapter = new RedisCache(
    new Flipper.Adapters.Memory(),
    client as Partial<Redis> as Redis,
    Duration.seconds(0),
  );

  await adapter.features();

  expect(client.set).toHaveBeenCalledOnce();
  expect(client.setex).not.toHaveBeenCalled();
});
