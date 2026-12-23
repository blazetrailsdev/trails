import {
  CommandError,
  Future,
  FutureNotReady,
  PipelinedConnection,
  RedisClientError,
} from "@blazetrails/redis";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbCBasicObject, rbObjClass } from "@blazetrails/ruby-compat/object";
import { Interrupt } from "@blazetrails/ruby-compat/signal-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "../helper.js";

const stubs = vi.hoisted(() => ({ new: null as (() => never) | null }));

vi.mock("@blazetrails/redis/pipeline.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@blazetrails/redis/pipeline.js")>();
  return {
    ...actual,
    PipelinedConnection: new Proxy(actual.PipelinedConnection, {
      construct: (target, args, newTarget) =>
        stubs.new ? stubs.new() : (Reflect.construct(target, args, newTarget) as object),
    }),
  };
});

type RawPipeline = ConstructorParameters<typeof PipelinedConnection>[0];
type MethodMissing = Record<
  "doesntExist" | "doesntExistAgain" | "zincryby",
  (...args: unknown[]) => Future
>;

const redisClientError = (klass: string) =>
  class {
    static [Symbol.hasInstance](error: unknown): boolean {
      return error instanceof RedisClientError && error.klass === klass;
    }
  };
const RedisClient = {
  CommandError: redisClientError("RedisClient::CommandError"),
  WrongTypeError: redisClientError("RedisClient::WrongTypeError"),
};

describe.runIf(process.env.REDIS_URL)("TestPipeliningCommands", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("bulk commands", async () => {
    await r().pipelined((p) => {
      p.lpush("foo", "s1");
      p.lpush("foo", "s2");
    });

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lpop("foo")).toBe("s2");
    expect(await r().lpop("foo")).toBe("s1");
  });

  it("multi bulk commands", async () => {
    await r().pipelined((p) => {
      p.mset("foo", "s1", "bar", "s2");
      p.mset("baz", "s3", "qux", "s4");
    });

    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBe("s2");
    expect(await r().get("baz")).toBe("s3");
    expect(await r().get("qux")).toBe("s4");
  });

  it("bulk and multi bulk commands mixed", async () => {
    await r().pipelined((p) => {
      p.lpush("foo", "s1");
      p.lpush("foo", "s2");
      p.mset("baz", "s3", "qux", "s4");
    });

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lpop("foo")).toBe("s2");
    expect(await r().lpop("foo")).toBe("s1");
    expect(await r().get("baz")).toBe("s3");
    expect(await r().get("qux")).toBe("s4");
  });

  it("multi bulk and bulk commands mixed", async () => {
    await r().pipelined((p) => {
      p.mset("baz", "s3", "qux", "s4");
      p.lpush("foo", "s1");
      p.lpush("foo", "s2");
    });

    expect(await r().llen("foo")).toBe(2);
    expect(await r().lpop("foo")).toBe("s2");
    expect(await r().lpop("foo")).toBe("s1");
    expect(await r().get("baz")).toBe("s3");
    expect(await r().get("qux")).toBe("s4");
  });

  it("pipelined with an empty block", async () => {
    await r().pipelined(() => {});

    expect(await r().dbsize()).toBe(0);
  });

  it("returning the result of a pipeline", async () => {
    const result = await r().pipelined((p) => {
      p.set("foo", "bar");
      p.get("foo");
      p.get("bar");
    });

    expect(result).toEqual(["OK", "bar", null]);
  });

  it("assignment of results inside the block", async () => {
    let first!: Future<boolean>;
    let second!: Future<boolean>;
    await r().pipelined((p) => {
      first = p.isSadd("foo", 1);
      second = p.isSadd("foo", 1);
    });

    expect(first.value).toBe(true);
    expect(second.value).toBe(false);
  });

  it("assignment of results inside the block with errors", async () => {
    let first!: Future<boolean>;
    let second!: Future<boolean>;
    await expect(
      r().pipelined((p) => {
        (p as unknown as MethodMissing).doesntExist();
        first = p.isSadd("foo", 1);
        second = p.isSadd("foo", 1);
      }),
    ).rejects.toThrow(CommandError);

    expect(() => first.value).toThrow(FutureNotReady);
    expect(() => second.value).toThrow(FutureNotReady);
  });

  it("assignment of results inside the block without raising exception", async () => {
    let first!: Future;
    let second!: Future<boolean>;
    let third!: Future<boolean>;
    await r().pipelined({ exception: false }, (p) => {
      first = (p as unknown as MethodMissing).doesntExist();
      second = p.isSadd("foo", 1);
      third = p.isSadd("foo", 1);
    });

    expect((first.value as RedisClientError).klass).toBe("RedisClient::CommandError");
    expect(second.value).toBe(true);
    expect(third.value).toBe(false);
  });

  it("assignment of results inside a nested block", async () => {
    let first!: Future<boolean>;
    let second!: Future<boolean>;
    await r().pipelined((p) => {
      first = p.isSadd("foo", 1);

      p.pipelined((p2) => {
        second = p2.isSadd("foo", 1);
      });
    });

    expect(first.value).toBe(true);
    expect(second.value).toBe(false);
  });

  it("nested pipelining returns without raising exception", async () => {
    const result = await r().pipelined({ exception: false }, (p1) => {
      (p1 as unknown as MethodMissing).doesntExist();
      p1.set("foo", "42");
      p1.pipelined((p2) => {
        (p2 as unknown as MethodMissing).doesntExistAgain();
        p2.set("bar", "99");
      });
    });

    expect(result[0] instanceof RedisClient.CommandError).toBeTruthy();
    expect((result[0] as RedisClientError).command).toEqual(["doesnt_exist"]);

    expect(result[1]).toBe("OK");

    expect(result[2] instanceof RedisClient.CommandError).toBeTruthy();
    expect((result[2] as RedisClientError).command).toEqual(["doesnt_exist_again"]);

    expect(result[3]).toBe("OK");

    expect(await r().get("foo")).toBe("42");
    expect(await r().get("bar")).toBe("99");
  });

  it("futures raise when confused with something else", async () => {
    let result!: Future<boolean>;
    await r().pipelined((p) => {
      result = p.isSadd("foo", 1);
    });

    expect(() => result.toString()).toThrow(TypeError);
  });

  it("futures raise when trying to access their values too early", async () => {
    await r().pipelined((p) => {
      expect(() => p.sadd("foo", 1).value).toThrow(FutureNotReady);
    });
  });

  it("futures raise a new error each time they are accessed too early", async () => {
    await r().pipelined((p) => {
      const future = p.sadd("foo", 1);
      let first!: Error;
      let second!: Error;
      expect(() => {
        try {
          return future.value;
        } catch (error) {
          throw (first = error as Error);
        }
      }).toThrow(FutureNotReady);
      expect(() => {
        try {
          return future.value;
        } catch (error) {
          throw (second = error as Error);
        }
      }).toThrow(FutureNotReady);

      expect(second).not.toBe(first);
      expect(excBacktrace(first)).not.toBeNull();
    });
  });

  it("futures raise when command errors and needs transformation", async () => {
    await expect(
      r().pipelined((p) => {
        p.zadd("set", "1", "one");
        (p as unknown as MethodMissing).zincryby("set", "fail", "one");
      }),
    ).rejects.toThrow(CommandError);
  });

  it("futures can be identified", async () => {
    let result!: Future<number>;
    await r().pipelined((p) => {
      result = p.sadd("foo", 1);
    });

    expect(rbObjIsKindOf(result, Future)).toBe(true);
    expect(rbObjIsKindOf(result, rbCBasicObject)).toBe(true);
    expect(rbObjClass(result)).toBe(Future);
  });

  it("returning the result of an empty pipeline", async () => {
    const result = await r().pipelined(() => {});

    expect(result).toEqual([]);
  });

  it("nesting pipeline blocks", async () => {
    await r().pipelined((p) => {
      p.set("foo", "s1");
      p.pipelined((p2) => {
        p2.set("bar", "s2");
      });
    });

    expect(await r().get("foo")).toBe("s1");
    expect(await r().get("bar")).toBe("s2");
  });

  it("info in a pipeline returns hash", async () => {
    const result = await r().pipelined((p) => {
      p.info();
    });

    expect(rbObjIsKindOf(result[0], Hash)).toBeTruthy();
  });

  it("config get in a pipeline returns hash", async () => {
    const result = await r().pipelined((p) => {
      p.config("get", "*");
    });

    expect(rbObjIsKindOf(result[0], Hash)).toBeTruthy();
  });

  it("hgetall in a pipeline returns hash", async () => {
    await r().hmset("hash", "field", "value");
    let future!: Future<Record<string, string>>;
    const result = await r().pipelined((p) => {
      future = p.hgetall("hash");
    });

    expect(result).toEqual([{ field: "value" }]);
    expect(future.value).toEqual({ field: "value" });
  });

  it("zpopmax in a pipeline produces future", async () => {
    await r().zadd("sortedset", 1.0, "value");
    let future!: Future;
    const result = await r().pipelined((pipeline) => {
      future = pipeline.zpopmax("sortedset");
    });

    expect(result).toEqual([["value", 1.0]]);
    expect(future.value).toEqual(["value", 1.0]);
  });

  it("set with ifeq in a pipeline returns boolean", () =>
    t.targetVersion("8.4.0", async () => {
      await r().set("foo", "bar");
      const result = await r().pipelined((pipeline) => {
        pipeline.set("foo", "baz", { ifeq: "bar" });
        pipeline.set("foo", "qux", { ifeq: "nope" });
      });
      expect(result).toEqual([true, false]);
    }));

  it("error in a multi in a non raising pipeline", async () => {
    await r().set("string", "value");
    let future!: Future;

    await r().pipelined({ exception: false }, async (pipeline) => {
      await pipeline.multi((transaction) => {
        future = transaction.isSadd("string", "member");
      });
    });

    expect(future.value).toBeInstanceOf(RedisClient.WrongTypeError);
  });

  it("exec error in a non raising pipeline", async () => {
    let queuedFuture!: Future;
    let commandErrorFuture!: Future;
    let multiFuture!: Future;
    const result = await r().pipelined({ exception: false }, async (pipeline) => {
      multiFuture = await pipeline.multi((transaction) => {
        queuedFuture = transaction.set("key", "value");
        commandErrorFuture = transaction.call("doesnt_exist");
      });
    });

    expect(multiFuture.value).toBeInstanceOf(RedisClient.CommandError);
    expect(result.at(-1)).toBe(multiFuture.value);
    expect(queuedFuture.value).toBe(multiFuture.value);
    expect(commandErrorFuture.value).toBeInstanceOf(RedisClient.CommandError);
    expect(commandErrorFuture.value).not.toBe(multiFuture.value);
  });

  it("hgetall in a multi in a pipeline returns hash", async () => {
    let future!: Future<Record<string, string>>;
    let result = await r().pipelined(async (p) => {
      await p.multi((m) => {
        m.hmset("hash", "field", "value", "field2", "value2");
        future = m.hgetall("hash");
      });
    });

    result = result.at(-1) as unknown[];

    expect(result.at(-1)).toEqual({ field: "value", field2: "value2" });
    expect(future.value).toEqual({ field: "value", field2: "value2" });
  });

  it("keys in a pipeline", async () => {
    await r().set("key", "value");
    const result = await r().pipelined((p) => {
      p.keys("*");
    });

    expect(result[0]).toEqual(["key"]);
  });

  it("pipeline yields a connection", async () => {
    await r().pipelined((p) => {
      p.set("foo", "bar");
    });

    expect(await r().get("foo")).toBe("bar");
  });

  it("pipelined connection preserves positional futures", () => {
    const callV = vi.fn((_command, block) => block("PONG"));
    const futures: Future[] = [];
    const pipeline = new PipelinedConnection({ callV } as unknown as RawPipeline, futures);

    const future = pipeline.ping();

    expect(futures.at(-1)).toBe(future);
    expect(callV).toHaveBeenCalledExactlyOnceWith(["ping"], expect.any(Function));
  });

  it("nested transaction preserves client defaults", async () => {
    const client = { db: 2, timeout: 3 } as unknown as RawPipeline;
    const migrate = ["migrate", "127.0.0.1", 6379, "key", 2, 3];
    const callV = vi
      .fn((command: unknown[], _block: (result: unknown) => void): void => {
        throw new Error(`unexpected invocation: ${command}`);
      })
      .mockImplementationOnce((_command, block) => block("OK"))
      .mockImplementationOnce((_command, block) => block("QUEUED"))
      .mockImplementationOnce((_command, block) => block(["OK"]));
    const rawPipeline = { callV } as unknown as RawPipeline;
    const pipeline = new PipelinedConnection(rawPipeline, undefined, { client });

    await pipeline.multi((transaction) => {
      transaction.migrate("key", { host: "127.0.0.1", port: 6379 });
    });

    expect(callV).toHaveBeenNthCalledWith(1, ["multi"], expect.any(Function));
    expect(callV).toHaveBeenNthCalledWith(2, migrate, expect.any(Function));
    expect(callV).toHaveBeenNthCalledWith(3, ["exec"], expect.any(Function));
  });

  it("pipeline select", async () => {
    await r().select(1);
    await r().set("db", "1");

    await r().pipelined((p) => {
      p.select(2);
      p.set("db", "2");
    });

    await r().select(1);
    expect(await r().get("db")).toBe("1");

    await r().select(2);
    expect(await r().get("db")).toBe("2");
  });

  it("pipeline interrupt preserves client", async () => {
    const original = r()._client;
    stubs.new = () => {
      throw new Interrupt();
    };
    try {
      await expect(r().pipelined(() => {})).rejects.toThrow(Interrupt);
    } finally {
      stubs.new = null;
    }
    expect(original).toBe(r()._client);
  });
});
