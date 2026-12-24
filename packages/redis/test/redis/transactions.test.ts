import { CommandError, type Future, FutureNotReady, type Redis } from "@blazetrails/redis";
import { _setMultiConnection, MultiConnection } from "@blazetrails/redis/multi-connection-slot.js";
import { block, Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { LocalJumpError } from "@blazetrails/ruby-compat/local-jump-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Interrupt } from "@blazetrails/ruby-compat/signal-exception";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestTransactions", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("multi discard", async () => {
    await expect(r().multi()).rejects.toThrow(LocalJumpError);
  });

  it("multi exec with a block", async () => {
    await r().multi((multi) => {
      multi.set("foo", "s1");
    });

    expect(await r().get("foo")).toBe("s1");
  });

  it("multi exec with a block doesn t return replies for multi and exec", async () => {
    const [r1, r2, nothingElse] = (await r().multi((multi) => {
      multi.set("foo", "s1");
      multi.get("foo");
    }))!;

    expect(r1).toBe("OK");
    expect(r2).toBe("s1");
    expect(nothingElse ?? null).toBeNull();
  });

  it("multi in pipeline", async () => {
    let fooFuture!: Future;
    let barFuture!: Future;
    let multiFuture!: Future;
    const response = await r().pipelined(async (pipeline) => {
      multiFuture = await pipeline.multi((multi) => {
        multi.set("foo", "s1");
        fooFuture = multi.get("foo");
      });

      await pipeline.multi((multi) => {
        multi.set("bar", "s2");
        barFuture = multi.get("bar");
      });
    });

    expect(response).toEqual([
      "OK",
      "QUEUED",
      "QUEUED",
      ["OK", "s1"],
      "OK",
      "QUEUED",
      "QUEUED",
      ["OK", "s2"],
    ]);

    expect(multiFuture.value).toEqual(["OK", "s1"]);

    expect(fooFuture.value).toBe("s1");
    expect(barFuture.value).toBe("s2");
  });

  it("assignment inside multi exec block", async () => {
    let first!: Future<boolean>;
    let second!: Future<boolean>;
    await r().multi((m) => {
      first = m.isSadd("foo", 1);
      second = m.isSadd("foo", 1);
    });

    expect(first.value).toBe(true);
    expect(second.value).toBe(false);
  });

  it("assignment inside multi exec block with delayed command errors", async () => {
    let first!: Future;
    let second!: Future;
    await expect(
      r().multi((m) => {
        first = m.set("foo", "s1");
        second = m.incr("foo");
      }),
    ).rejects.toThrow(CommandError);

    expect(first.value).toBe("OK");
    expect(() => second.value).toThrow(FutureNotReady);
  });

  it("assignment inside multi exec block with immediate command errors", async () => {
    let first!: Future;
    let second!: Future;
    await expect(
      r().multi((m) => {
        (m as unknown as { doesntExist(): Future }).doesntExist();
        first = m.sadd("foo", 1);
        second = m.sadd("foo", 1);
      }),
    ).rejects.toThrow(CommandError);

    expect(() => first.value).toThrow(FutureNotReady);
    expect(() => second.value).toThrow(FutureNotReady);
  });

  it("raise immediate errors in multi exec", async () => {
    await expect(
      r().multi((multi) => {
        multi.set("bar", "s2");
        throw new RuntimeError("Some error");
      }),
    ).rejects.toThrow(RuntimeError);

    expect(await r().get("bar")).toBeNull();
    expect(await r().get("baz")).toBeNull();
  });

  it("transformed replies as return values for multi exec block", async () => {
    const [info] = (await r().multi((transaction) => {
      transaction.info();
    }))!;

    expect(info).toBeExactInstanceOf(Hash);
  });

  it("transformed replies inside multi exec block", async () => {
    let info!: Future;
    await r().multi((transaction) => {
      info = transaction.info();
    });

    expect(rbObjIsKindOf(info.value, Hash)).toBeTruthy();
  });

  it("raise command errors when reply is not transformed", async () => {
    await expect(
      r().multi((m) => {
        m.set("foo", "s1");
        m.incr("foo");
        m.lpush("foo", "value");
      }),
    ).rejects.toThrow(CommandError);

    expect(await r().get("foo")).toBe("s1");
  });

  it("empty multi exec", async () => {
    let result: unknown[] | null = null;

    await t.redisMock({ exec: () => "-ERROR" }, async (redis) => {
      result = await redis.multi(() => {});
    });

    expect(result).toEqual([]);
  });

  it("raise command errors when reply is transformed from int to boolean", async () => {
    await expect(
      r().multi((m) => {
        m.set("foo", 1);
        m.sadd("foo", 2);
      }),
    ).rejects.toThrow(CommandError);
  });

  it("raise command errors when reply is transformed from ok to boolean", async () => {
    await expect(
      r().multi((m) => {
        m.set("foo", 1, { ex: 0, nx: true });
      }),
    ).rejects.toThrow(CommandError);
  });

  it("raise command errors when reply is transformed to float", async () => {
    await expect(
      r().multi((m) => {
        m.set("foo", 1);
        m.zscore("foo", "b");
      }),
    ).rejects.toThrow(CommandError);
  });

  it("raise command errors when reply is transformed to floats", async () => {
    await expect(
      r().multi((m) => {
        m.zrange("a", "b", 5, { withScores: true });
      }),
    ).rejects.toThrow(CommandError);
  });

  it("raise command errors when reply is transformed to hash", async () => {
    await expect(
      r().multi((m) => {
        m.set("foo", 1);
        m.hgetall("foo");
      }),
    ).rejects.toThrow(CommandError);
  });

  it("raise command errors when accessing futures after multi exec", async () => {
    let counter!: Future;
    await r()
      .multi((m) => {
        m.set("foo", "s1");
        counter = m.incr("foo");
      })
      .catch(() => null);

    let err: unknown = null;
    try {
      void counter.value;
    } catch (error) {
      err = error;
    }

    expect(err instanceof RuntimeError).toBeTruthy();
  });

  it("multi with a block yielding the client", async () => {
    await r().multi((multi) => {
      multi.set("foo", "s1");
    });

    expect(await r().get("foo")).toBe("s1");
  });

  it("multi with interrupt preserves client", async () => {
    const original = r()._client;
    const klass = MultiConnection;
    _setMultiConnection(
      new Proxy(klass, {
        construct: () => {
          throw new Interrupt();
        },
      }),
    );
    try {
      await expect(r().multi(() => {})).rejects.toThrow(Interrupt);
    } finally {
      _setMultiConnection(klass);
    }
    expect(original).toBe(r()._client);
  });

  it("raise command error when exec fails", async () => {
    await t.redisMock({ exec: () => "-ERROR" }, async (redis) => {
      await expect(
        redis.multi((m) => {
          m.set("foo", "s1");
        }),
      ).rejects.toThrow(CommandError);
    });
  });

  it("watch", async () => {
    const res = await r().watch("foo");

    expect(res).toBe("OK");
  });

  it("watch with an unmodified key", async () => {
    await r().watch("foo");
    await r().multi((multi) => {
      multi.set("foo", "s1");
    });

    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with an unmodified key passed as array", async () => {
    await r().watch(["foo", "bar"]);
    await r().multi((multi) => {
      multi.set("foo", "s1");
    });

    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with a modified key", async () => {
    await r().watch("foo");
    await r().set("foo", "s1");
    const res = await r().multi((multi) => {
      multi.set("foo", "s2");
    });

    expect(res).toBeNull();
    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with a modified key passed as array", async () => {
    await r().watch(["foo", "bar"]);
    await r().set("foo", "s1");
    const res = await r().multi((multi) => {
      multi.set("foo", "s2");
    });

    expect(res).toBeNull();
    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with a block and an unmodified key", async () => {
    const result = await r().watch(
      "foo",
      block((rd: Redis) => {
        expect(rd).toBe(r());

        return rd.multi((multi) => {
          multi.set("foo", "s1");
        });
      }),
    );

    expect(result).toEqual(["OK"]);
    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with a block and a modified key", async () => {
    const result = await r().watch(
      "foo",
      block(async (rd: Redis) => {
        expect(rd).toBe(r());

        await rd.set("foo", "s1");
        return await rd.multi((multi) => {
          multi.set("foo", "s2");
        });
      }),
    );

    expect(result).toBeNull();
    expect(await r().get("foo")).toBe("s1");
  });

  it("watch with a block that raises an exception", async () => {
    await r().set("foo", "s1");

    try {
      await r().watch(
        "foo",
        block(() => {
          throw new RuntimeError("test");
        }),
      );
    } catch (error) {
      if (!(error instanceof RuntimeError)) throw error;
    }

    await r().set("foo", "s2");

    await r().multi((multi) => {
      multi.set("foo", "s3");
    });

    expect(await r().get("foo")).toBe("s3");
  });

  it("unwatch with a modified key", async () => {
    await r().watch("foo");
    await r().set("foo", "s1");
    await r().unwatch();
    await r().multi((multi) => {
      multi.set("foo", "s2");
    });

    expect(await r().get("foo")).toBe("s2");
  });
});
