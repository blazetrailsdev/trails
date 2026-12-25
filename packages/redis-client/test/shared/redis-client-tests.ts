import {
  AuthenticationError,
  CommandError,
  Config,
  type ConfigOptions,
  DeadlineExceededError,
  PermissionError,
  type Pipeline,
  type PubSub,
  RedisClient,
} from "@blazetrails/redis-client";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { expect, it } from "vitest";
import { type ClientTest, tcpConfig, assertRaises } from "../support/client-test-helper.js";

const times = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const strings = (n: number): string[] => times(n).map(String);

export function RedisClientTests(shared: ClientTest): void {
  const t = shared as ClientTest<RedisClient>;
  const redis = (): RedisClient => t.redis;
  const newClient = (overrides?: ConfigOptions): RedisClient => t.newClient(overrides);

  it("has version", () => {
    expect(RedisClient.VERSION).toBeTypeOf("string");
  });

  it("config", async () => {
    expect(redis().config).toBeInstanceOf(Config);

    const redisConfig = RedisClient.config({ ...tcpConfig() });
    const client = redisConfig.newClient();
    expect(await client.call("PING")).toBe("PONG");
    client.close();
  });

  it("id", () => {
    expect(redis().id).toBeNull();
  });

  it("ping", async () => {
    expect(await redis().call("PING")).toBe("PONG");
  });

  it("empty call", async () => {
    await expect(redis().call()).rejects.toThrow(ArgumentError);

    await expect(redis().blockingCall(false)).rejects.toThrow(ArgumentError);

    await expect(redis().call([], [])).rejects.toThrow(ArgumentError);

    await redis().pipelined((pipeline) => {
      expect(() => pipeline.call()).toThrow(ArgumentError);
    });

    await redis().multi((transaction) => {
      expect(() => transaction.call()).toThrow(ArgumentError);
    });
  });

  it("call v", async () => {
    expect(await redis().call(["SET", "str", 42])).toBe("OK");
    expect(await redis().blockingCallV(1, ["SET", "str", 42])).toBe("OK");
    expect(await redis().callOnceV(["SET", "str", 42])).toBe("OK");

    let results = await redis().pipelined(async (pipeline) => {
      expect(await pipeline.call(["SET", "str", 42])).toBeNull();
      expect(await pipeline.blockingCallV(1, ["SET", "str", 42])).toBeNull();
      expect(await pipeline.callOnceV(["SET", "str", 42])).toBeNull();
    });
    expect(results).toEqual(["OK", "OK", "OK"]);

    results = (await redis().multi(async (transaction) => {
      expect(await transaction.call(["SET", "str", 42])).toBeNull();
      expect(await transaction.callOnceV(["SET", "str", 42])).toBeNull();
    }))!;
    expect(results).toEqual(["OK", "OK"]);

    const pubsub: PubSub = await redis().pubsub();
    expect(await pubsub.callV(["PING"])).toBeNull();
    pubsub.close();
  });

  it("acts as pool", async () => {
    expect(await redis().with((c) => c.call("PING"))).toBe("PONG");
    expect(redis().size).toBeTypeOf("number");
  });

  it("with deadline applies to the block", async () => {
    const redis = newClient({ timeout: 5 });
    const start = RedisClient.now();
    await redis.with({ deadline: 0.2 }, async (client) => {
      await expect(client.call("BLPOP", "with-deadline-list", "1")).rejects.toThrow(
        DeadlineExceededError,
      );
    });
    expect(RedisClient.now() - start).toBeLessThan(0.8);

    expect(await redis.call("PING")).toBe("PONG");
  });

  it("with expired deadline", async () => {
    await redis().with({ deadline: 0 }, async (client) => {
      await expect(client.call("PING")).rejects.toThrow(DeadlineExceededError);
    });

    expect(await redis().call("PING")).toBe("PONG");
  });

  it("status strings are frozen", async () => {
    expect(Object.isFrozen(await redis().call("SET", "str", "42"))).toBeTruthy();
    expect(Object.isFrozen(await redis().call("PING"))).toBeTruthy();
  });

  it("argument casting numeric", async () => {
    expect(await redis().call("SET", "str", 42)).toBe("OK");
    expect(await redis().call("GET", "str")).toBe("42");

    expect(await redis().call("SET", "str", 4.2)).toBe("OK");
    expect(await redis().call("GET", "str")).toBe("4.2");
  });

  it("argument casting symbol", async () => {
    expect(await redis().call("SET", "str", 42)).toBe("OK");
    expect(await redis().call("GET", "str")).toBe("42");
  });

  it("argument casting unsupported", async () => {
    await expect(redis().call("SET", "str", null)).rejects.toThrow(TypeError);

    await expect(redis().call("SET", "str", true)).rejects.toThrow(TypeError);

    await expect(redis().call("SET", "str", false)).rejects.toThrow(TypeError);
  });

  it("argument casting arrays", async () => {
    expect(await redis().call("LPUSH", "list", [1, 2, 3])).toBe(3);
    expect(await redis().call("LRANGE", "list", 0, 3)).toEqual(["3", "2", "1"]);

    let error = await assertRaises([TypeError], {}, () =>
      redis().call("LPUSH", "list", [1, [2, 3]]),
    );
    expect(error.message).toContain("Unsupported command argument type: Array");

    error = await assertRaises([TypeError], {}, () => redis().call("LPUSH", "list", [1, { 2: 3 }]));
    expect(error.message).toContain("Unsupported command argument type: Hash");
  });

  it("argument casting hashes", async () => {
    expect(await redis().call("HMSET", "hash", { bar: 1, baz: 2 })).toBe("OK");
    expect(await redis().call("HGETALL", "hash")).toEqual({ bar: "1", baz: "2" });

    let error = await assertRaises([TypeError], {}, () =>
      redis().call("HMSET", "hash", { bar: [1, 2] }),
    );
    expect(error.message).toContain("Unsupported command argument type: Array");

    error = await assertRaises([TypeError], {}, () =>
      redis().call("HMSET", "hash", { bar: { 1: 2 } }),
    );
    expect(error.message).toContain("Unsupported command argument type: Hash");
  });

  it("keyword arguments casting", async () => {
    expect(await redis().call("SET", "key", "val", { ex: 5 })).toBe("OK");
    expect(await redis().call("TTL", "key")).toBe(5);
  });

  it("pipeline argument casting numeric", async () => {
    expect(await redis().pipelined((p) => p.call("SET", "str", 42))).toEqual(["OK"]);
    expect(await redis().call("GET", "str")).toBe("42");

    expect(await redis().pipelined((p) => p.call("SET", "str", 4.2))).toEqual(["OK"]);
    expect(await redis().call("GET", "str")).toBe("4.2");
  });

  it("pipeline argument casting symbol", async () => {
    expect(await redis().pipelined((p) => p.call("SET", "str", 42))).toEqual(["OK"]);
    expect(await redis().call("GET", "str")).toBe("42");
  });

  it("pipeline argument casting arrays", async () => {
    expect(await redis().pipelined((p) => p.call("LPUSH", "list", [1, 2, 3]))).toEqual([3]);
    expect(await redis().call("LRANGE", "list", 0, 3)).toEqual(["3", "2", "1"]);

    let error = await assertRaises([TypeError], {}, () =>
      redis().pipelined((p) => p.call("LPUSH", "list", [1, [2, 3]])),
    );
    expect(error.message).toContain("Unsupported command argument type: Array");

    error = await assertRaises([TypeError], {}, () =>
      redis().pipelined((p) => p.call("LPUSH", "list", [1, { 2: 3 }])),
    );
    expect(error.message).toContain("Unsupported command argument type: Hash");
  });

  it("pipeline argument casting hashes", async () => {
    const hash = { bar: 1, baz: 2 };
    expect(await redis().pipelined((p) => p.call("HMSET", "hash", hash))).toEqual(["OK"]);
    expect(await redis().call("HGETALL", "hash")).toEqual({ bar: "1", baz: "2" });

    let error = await assertRaises([TypeError], {}, () =>
      redis().pipelined((p) => p.call("HMSET", "hash", { bar: [1, 2] })),
    );
    expect(error.message).toContain("Unsupported command argument type: Array");

    error = await assertRaises([TypeError], {}, () =>
      redis().pipelined((p) => p.call("HMSET", "hash", { bar: { 1: 2 } })),
    );
    expect(error.message).toContain("Unsupported command argument type: Hash");
  });

  it("empty pipeline", async () => {
    expect(await redis().pipelined((_p) => null)).toEqual([]);
  });

  it("large read pipelines", async () => {
    expect(await redis().call("LPUSH", "list", ...times(1000))).toBe(1000);
    const results = await redis().pipelined((pipeline) => {
      times(100).forEach(() => pipeline.call("LRANGE", "list", 0, -1));
    });
    expect(results.length).toBe(100);
  });

  it("large write pipelines", async () => {
    const results = await redis().pipelined((pipeline) => {
      times(10).forEach((i) => pipeline.call("SET", i, String(i).repeat(10485760)));
    });
    expect(results).toEqual(Array(10).fill("OK"));
  });

  it("pipeline with multiple error", async () => {
    let error = await assertRaises([CommandError], {}, () =>
      redis().pipelined((pipeline) => {
        pipeline.call("DOESNT-EXIST-1");
        pipeline.call("DOESNT-EXIST-2");
      }),
    );
    expect(error.command).toEqual(["DOESNT-EXIST-1"]);
    expect(error.nextError).toBeInstanceOf(CommandError);

    error = error.nextError as CommandError;
    expect(error.command).toEqual(["DOESNT-EXIST-2"]);
    expect(error.nextError).toBeNull();
  });

  it("get set", async () => {
    const string = "a".repeat(15_000);
    expect(await redis().call("SET", "foo", string)).toBe("OK");
    expect(await redis().call("GET", "foo")).toBe(string);
  });

  it("hashes", async () => {
    await redis().call("HMSET", "foo", "bar", "1", "baz", "2");
    expect(await redis().call("HGETALL", "foo")).toEqual({ bar: "1", baz: "2" });
  });

  it("call once", async () => {
    expect(await redis().callOnce("INCR", "counter")).toBe(1);

    let result = await redis().pipelined((pipeline) => pipeline.callOnce("INCR", "counter"));
    expect(result).toEqual([2]);

    result = (await redis().multi((transaction) => transaction.callOnce("INCR", "counter")))!;
    expect(result).toEqual([3]);
  });

  it("pipelining", async () => {
    const result = await redis().pipelined(async (pipeline) => {
      expect(await pipeline.call("SET", "foo", "42")).toBeNull();
      expect(await redis().call("SET", "foo", "21")).toBe("OK");
      expect(await pipeline.call("EXPIRE", "foo", "100")).toBeNull();
    });
    expect(result).toEqual(["OK", 1]);
  });

  it("pipelining error", async () => {
    const error = await assertRaises([CommandError], {}, () =>
      redis().pipelined((pipeline) => {
        pipeline.call("DOESNOTEXIST", 12);
        pipeline.call("SET", "foo", "42");
      }),
    );

    expect(error.command).toEqual(["DOESNOTEXIST", "12"]);
    expect(error.code).toBe("ERR");

    expect(await redis().call("GET", "foo")).toBe("42");
  });

  it("pipelining error with explicit raising exception", async () => {
    const error = await assertRaises([CommandError], {}, () =>
      redis().pipelined({ exception: true }, (pipeline) => {
        pipeline.call("DOESNOTEXIST", 12);
        pipeline.call("SET", "foo", "42");
      }),
    );

    expect(error.command).toEqual(["DOESNOTEXIST", "12"]);

    expect(await redis().call("GET", "foo")).toBe("42");
  });

  it("pipelining error without raising exception", async () => {
    const result = await redis().pipelined({ exception: false }, (pipeline) => {
      pipeline.call("DOESNOTEXIST", 12);
      pipeline.call("SET", "foo", "42");
    });

    expect(result[0]).toBeInstanceOf(CommandError);
    expect((result[0] as CommandError).command).toEqual(["DOESNOTEXIST", "12"]);

    expect(result[1]).toBe("OK");

    expect(await redis().call("GET", "foo")).toBe("42");
  });

  it("multi error", async () => {
    const error = await assertRaises([CommandError], {}, () =>
      redis().multi((pipeline) => {
        pipeline.call("DOESNOTEXIST", 12);
        pipeline.call("SET", "foo", "42");
      }),
    );

    expect(error.command).toEqual(["DOESNOTEXIST", "12"]);

    expect(await redis().call("GET", "foo")).toBeNull();
  });

  it("wrong type", async () => {
    await redis().call("SET", "str", "hello");

    let error = await assertRaises([CommandError], {}, () =>
      redis().call("SISMEMBER", "str", "member"),
    );
    expect(error.command).toEqual(["SISMEMBER", "str", "member"]);
    expect(error.message).toMatch(
      /WRONGTYPE Operation against a key holding the wrong kind of value (.*:.*)/,
    );

    error = await assertRaises([CommandError], {}, () =>
      redis().pipelined((pipeline) => pipeline.call("SISMEMBER", "str", "member")),
    );
    expect(error.command).toEqual(["SISMEMBER", "str", "member"]);
    expect(error.message).toMatch(
      /WRONGTYPE Operation against a key holding the wrong kind of value (.*:.*)/,
    );

    error = await assertRaises([CommandError], {}, () =>
      redis().multi((transaction) => transaction.call("SISMEMBER", "str", "member")),
    );
    expect(error.command).toEqual(["SISMEMBER", "str", "member"]);
    expect(error.message).toMatch(
      /WRONGTYPE Operation against a key holding the wrong kind of value (.*:.*)/,
    );
  });

  it("command missing", async () => {
    const error = await assertRaises([CommandError], {}, () => redis().call("DOESNOTEXIST", "foo"));
    expect(error.message).toMatch(/ERR unknown command .DOESNOTEXIST.*\(.*:.*\)/);
  });

  it("authentication", async () => {
    await redis().call("ACL", "DELUSER", "AzureDiamond");
    await redis().call(...["ACL", "SETUSER", "AzureDiamond", ">hunter2", "on", "+PING", "+CLIENT"]);
    await redis().call("ACL", "DELUSER", "backup_admin");
    await redis().call(
      ...["ACL", "SETUSER", "backup_admin", ">hunter2", "on", "~*", "&*", "+@all"],
    );
    const backup = newClient({ username: "backup_admin", password: "hunter2" });
    await backup.call("ACL", "SETUSER", "default", "off");

    try {
      let client = newClient({ username: "AzureDiamond", password: "hunter2" });
      expect(await client.call("PING")).toBe("PONG");

      await expect(client.call("GET", "foo")).rejects.toThrow(PermissionError);

      client = newClient({ username: "AzureDiamond", password: "trolilol" });
      let error = await assertRaises([AuthenticationError], {}, () => client.call("PING"));
      expect(error.message).toMatch(/WRONGPASS invalid username-password pair/);

      error = await assertRaises([AuthenticationError], {}, () => client.call("PING"));
      expect(error.message).toMatch(/WRONGPASS invalid username-password pair/);

      await redis().call("ACL", "DELUSER", "AnotherUser");
      await backup.call("ACL", "SETUSER", "AnotherUser", ">boom", "off", "+PING", "+CLIENT");
      client = newClient({ username: "AnotherUser", password: "boom" });
      error = await assertRaises([AuthenticationError], {}, () => client.callOnce("PING"));
      expect(error.message).toMatch(/WRONGPASS invalid username-password pair/);

      await backup.call("ACL", "SETUSER", "AnotherUser", "on");
      expect(await client.callOnce("PING")).toBe("PONG");
      expect(await client.call("CLIENT", "INFO")).toMatch(/user=AnotherUser/);

      client = newClient({ username: "GreenOpal", password: "boom" });
      error = await assertRaises([AuthenticationError], {}, () => client.call("PING"));
      expect(error.message).toMatch(/WRONGPASS invalid username-password pair/);
    } finally {
      await backup.call("ACL", "SETUSER", "default", "on");
    }
  });

  it("prelude failure", async () => {
    const client = newClient({ db: 100 });
    let error = await assertRaises([CommandError], {}, () => client.call("PING"));
    expect(error.message).toMatch(/ERR DB index is out of range/);

    error = await assertRaises([CommandError], {}, () => client.call("PING"));
    expect(error.message).toMatch(/ERR DB index is out of range/);
  });

  it("noauth", async () => {
    await redis().call("ACL", "DELUSER", "AzureDiamond");
    await redis().call(
      ...["ACL", "SETUSER", "AzureDiamond", ">hunter2", "on", "~*", "&*", "+@all"],
    );
    const backup = newClient({ username: "AzureDiamond", password: "hunter2" });
    await backup.call("ACL", "SETUSER", "default", "off");

    try {
      const client = newClient({ protocol: 2 });
      const error = await assertRaises([CommandError], {}, () => client.call("PING"));
      expect(error.message).toMatch(/NOAUTH Authentication required/);

      await backup.call("ACL", "SETUSER", "default", "on");
      await client.call("PING");
    } finally {
      await backup.call("ACL", "SETUSER", "default", "on");
    }
  });

  it("transaction", async () => {
    const result = await redis().multi((transaction) => {
      transaction.call("SET", "foo", "1");
      transaction.call("EXPIRE", "foo", "42");
    });
    expect(result).toEqual(["OK", 1]);
  });

  it("empty transaction", async () => {
    const result = await redis().multi((_transaction) => null);
    expect(result).toEqual([]);
  });

  it("transaction abort", async () => {
    const otherClient = newClient();

    await redis().call("SET", "foo", "1");

    const result = await redis().multi({ watch: ["foo"] }, async (transaction) => {
      const counter = kernelInteger(await redis().call("GET", "foo"));

      await otherClient.call("SET", "foo", "2");

      transaction.call("SET", "foo", String(counter + 1));
      transaction.call("EXPIRE", "foo", "42");
    });
    expect(result).toBeNull();
  });

  it("transaction watch reset", async () => {
    const otherClient = newClient();

    await expect(
      redis().multi({ watch: ["foo"] }, (_transaction) => {
        throw new RuntimeError("oops");
      }),
    ).rejects.toThrow(RuntimeError);

    const result = await redis().multi(async (transaction) => {
      await otherClient.call("SET", "foo", "2");
      transaction.call("SET", "foo", "3");
    });
    expect(result).toEqual(["OK"]);
    expect(await redis().call("GET", "foo")).toBe("3");
  });

  it("empty transaction watch reset", async () => {
    const otherClient = newClient();

    await redis().multi({ watch: ["foo"] }, (_t) => null);

    const result = await redis().multi(async (transaction) => {
      await otherClient.call("SET", "foo", "2");
      transaction.call("SET", "foo", "3");
    });
    expect(result).toEqual(["OK"]);
    expect(await redis().call("GET", "foo")).toBe("3");
  });

  it("call timeout false", async () => {
    const thr = new Thread(async () => {
      const client = newClient();
      return await client.blockingCall(false, "BRPOP", "list", "0");
    });
    expect(await thr.join(0.3)).toBeNull();
    await redis().call("LPUSH", "list", "token");
    expect(await thr.join(0.3)).not.toBeNull();
    expect(await thr.value()).toEqual(["list", "token"]);
  });

  it("call timeout zero", async () => {
    const thr = new Thread(async () => {
      const client = newClient();
      return await client.blockingCall(0, "BRPOP", "list", "0");
    });
    expect(await thr.join(0.3)).toBeNull();
    await redis().call("LPUSH", "list", "token");
    expect(await thr.join(0.3)).not.toBeNull();
    expect(await thr.value()).toEqual(["list", "token"]);
  });

  it("pipelined call timeout", async () => {
    const thr = new Thread(async () => {
      const client = newClient();
      return await client.pipelined((pipeline) => {
        pipeline.blockingCall(false, "BRPOP", "list", "0", (r: string[]) =>
          r.map((s) => s.toUpperCase()),
        );
      });
    });
    expect(await thr.join(0.3)).toBeNull();
    await redis().call("LPUSH", "list", "token");
    expect(await thr.join(0.3)).not.toBeNull();
    expect(await thr.value()).toEqual([["LIST", "TOKEN"]]);
  });

  it("multi call timeout", async () => {
    await expect(
      redis().multi((transaction) =>
        (transaction as unknown as Pipeline).blockingCall(false, "BRPOP", "list", "0"),
      ),
    ).rejects.toThrow(globalThis.TypeError);
  });

  it("blocking call timeout", async () => {
    expect(await redis().blockingCall(0.5, "BRPOP", "list", "0.1")).toBeNull();
    expect(await redis().call("SET", "foo", "bar")).toBe("OK");
  });

  it("blocking call long timeout", async () => {
    const client = newClient({ timeout: 0.5 });
    expect(await client.blockingCall(0.5, "BRPOP", "list", "0.5")).toBeNull();
    expect(await client.blockingCallV(0.5, ["BRPOP", "list", "0.5"])).toBeNull();

    let result: unknown = await client.pipelined((pipeline) => {
      pipeline.blockingCall(0.5, "BRPOP", "list", "0.5");
      pipeline.blockingCallV(0.5, ["BRPOP", "list", "0.5"]);
    });

    expect(result).toEqual([null, null]);

    result = await client.multi((pipeline) => {
      pipeline.call("BRPOP", "list", "0.5");
      pipeline.callV(["BRPOP", "list", "0.5"]);
    });

    expect(result).toEqual([null, null]);
  });

  it("blocking call timeout retries", async () => {
    const redis = newClient({ timeout: 0.5, reconnectAttempts: [3.0] });
    const start = RedisClient.now();
    expect(await redis.blockingCall(0.1, "BRPOP", "list", "0.1")).toBeNull();
    const duration = RedisClient.now() - start;
    expect(duration < 0.5).toBeTruthy();
  });

  it("scan", async () => {
    await redis().call("MSET", ...times(100));
    const expectedKeys = times(100)
      .filter((i) => i % 2 === 0)
      .map(String)
      .sort();

    let keys: string[] = [];
    await redis().scan((key: string) => keys.push(key));
    expect(keys.sort()).toEqual(expectedKeys);

    keys = [];
    await redis().scan("COUNT", "10", (key: string) => keys.push(key));
    expect(keys.sort()).toEqual(expectedKeys);
  });

  it("scan iterator", async () => {
    await redis().call("MSET", ...times(100));
    const expectedKeys = times(100)
      .filter((i) => i % 2 === 0)
      .map(String)
      .sort();

    let keys = await redis().scan().toA();
    expect(keys.sort()).toEqual(expectedKeys);

    keys = await redis().scan({ count: 10 }).toA();
    expect(keys.sort()).toEqual(expectedKeys);
  });

  it("sscan", async () => {
    await redis().call("SADD", "large-set", ...times(100));
    const expectedElements = strings(100).sort();

    let elements: string[] = [];
    await redis().sscan("large-set", (element: string) => elements.push(element));
    expect(elements.sort()).toEqual(expectedElements);

    elements = await redis().sscan("large-set").toA();
    expect(elements.sort()).toEqual(expectedElements);

    elements = [];
    await redis().sscan("large-set", "COUNT", "10", (element: string) => elements.push(element));
    expect(elements.sort()).toEqual(expectedElements);
  });

  const pairs = (): [string, string][] => times(50).map((i) => [String(i * 2), String(i * 2 + 1)]);

  it("zscan", async () => {
    await redis().call("ZADD", "large-set", ...times(100));
    const expectedElements = Object.fromEntries(pairs().map(([k, v]) => [v, k]));

    let elements: Record<string, string> = {};
    await redis().zscan("large-set", (element: string, score: string) => {
      elements[element] = score;
    });
    expect(elements).toEqual(expectedElements);

    elements = Object.fromEntries(await redis().zscan("large-set").toA());
    expect(elements).toEqual(expectedElements);

    elements = {};
    await redis().zscan("large-set", "COUNT", "10", (element: string, score: string) => {
      elements[element] = score;
    });
    expect(elements).toEqual(expectedElements);
  });

  it("hscan", async () => {
    await redis().call("HMSET", "large-hash", ...times(100));
    const expectedPairs = pairs();

    let actual: [string, string][] = [];
    await redis().hscan("large-hash", (key: string, value: string) => actual.push([key, value]));
    expect(actual).toEqual(expectedPairs);

    actual = await redis().hscan("large-hash").toA();
    expect(actual).toEqual(expectedPairs);

    actual = [];
    await redis().hscan("large-hash", "COUNT", "10", (key: string, value: string) =>
      actual.push([key, value]),
    );
    expect(actual).toEqual(expectedPairs);
  });

  it("timeouts are adjustable on the client", async () => {
    await redis().close();
    redis().connectTimeout = 1;
    redis().readTimeout = 1;
    redis().writeTimeout = 1;

    expect(await redis().call("PING")).toBe("PONG");
    redis().connectTimeout = 2;
    redis().readTimeout = 2;
    redis().writeTimeout = 2;
  });

  it("custom result casting", async () => {
    const positive = (m: number): boolean => m > 0;
    expect(await redis().call("SISMEMBER", "set", "unknown")).toBe(0);
    expect(await redis().call("SISMEMBER", "set", "unknown", positive)).toBe(false);
    expect(await redis().pipelined((p) => p.call("SISMEMBER", "set", "unknown", positive))).toEqual(
      [false],
    );
    expect(await redis().multi((p) => p.call("SISMEMBER", "set", "unknown", positive))).toEqual([
      false,
    ]);
  });

  it("verbatim string reply", async () => {
    expect((await redis().call<string>("INFO")).slice(0, 8)).toBe("# Server");
  });

  it("resp2 nil string", async () => {
    t.redis = newClient({ protocol: 2 });
    await redis().call("SET", "foo", "bar");
    expect(await redis().call("GETDEL", "foo")).toBe("bar");
    expect(await redis().call("GET", "foo")).toBeNull();
  });

  it("resp2 limited type casting", async () => {
    t.redis = newClient({ protocol: 2 });
    expect(await redis().call("INCR", "foo")).toBe(1);
    await redis().call("HMSET", "hash", "foo", "bar");
    expect(await redis().call("HGETALL", "hash")).toEqual(["foo", "bar"]);
  });

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`fork`) — Node cannot fork the process with the client's heap.
  it.skip("handle fork", () => {});

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`fork`) — Node cannot fork the process with the client's heap.
  it.skip("closing in child doesnt impact parent", () => {});
}
