import { Decorator, RedisClient } from "@blazetrails/redis-client";
import type { Included } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ClientTest, tcpConfig } from "../support/client-test-helper.js";

interface CompatHost {
  _client: { call(...args: unknown[]): unknown };
}

const USED_COMMANDS = ["get", "set", "llen", "lpush", "hset", "hget", "expire"] as const;

const CompatMethods = {
  info(this: CompatHost): unknown {
    return this._client.call("INFO", (info: string) =>
      Object.fromEntries(
        info
          .split("\r\n")
          .filter((line) => line.includes(":"))
          .map((line) => line.split(":", 2)),
      ),
    );
  },

  evalsha(this: CompatHost, sha: string, keys: string[], argv: unknown[]): unknown {
    return this._client.call("EVALSHA", sha, keys.length, ...keys, ...argv);
  },

  ...(Object.fromEntries(
    USED_COMMANDS.map((name) => [
      name,
      function (this: CompatHost, ...args: unknown[]): unknown {
        return this._client.call(name, ...args);
      },
    ]),
  ) as Record<(typeof USED_COMMANDS)[number], (this: CompatHost, ...args: unknown[]) => unknown>),
};

class CompatClient extends Decorator.create(CompatMethods) {}

describe("a commands mixin that calls @client, as Sidekiq's CompatMethods does", () => {
  const t = new ClientTest(
    (overrides) =>
      new CompatClient(RedisClient.config({ ...tcpConfig(), ...overrides }).newClient()),
  );

  beforeEach(() => t.setup());
  afterEach(() => t.teardown());

  it("answers its commands on the client", async () => {
    expect(await t.redis.set("key", "value", { ex: 60 })).toBe("OK");
    expect(await t.redis.get("key")).toBe("value");
    expect(await t.redis.info()).toMatchObject({ redis_mode: "standalone" });
    const sha = await t.redis.call("SCRIPT", "LOAD", "return {KEYS[1], ARGV[1]}");
    expect(await t.redis.evalsha(sha as string, ["a"], [1])).toEqual(["a", "1"]);
  });

  it("answers its commands on a pipeline and a transaction", async () => {
    const block = (pipeline: object): void => {
      const p = pipeline as Included<typeof CompatMethods>;
      p.lpush("queue", ["a", "b"]);
      p.llen("queue");
      p.hset("hash", { field: 1 });
      p.hget("hash", "field");
      p.expire("hash", 60);
    };
    expect(await t.redis.pipelined(block)).toEqual([2, 2, 1, "1", 1]);
    expect(await t.redis.multi(block)).toEqual([4, 4, 0, "1", 1]);
  });

  it("answers its commands inside with", async () => {
    await t.redis.with(async (conn) => {
      expect(conn).toBeInstanceOf(CompatClient);
      expect(await conn.set("key", "value")).toBe("OK");
    });
  });
});
