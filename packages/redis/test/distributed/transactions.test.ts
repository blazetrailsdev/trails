import {
  CannotDistribute,
  CommandError,
  ConnectionError,
  Distributed as RedisDistributed,
  Redis,
} from "@blazetrails/redis";
import { block } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Distributed, NODES, OPTIONS, PORT, PROTOCOL } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedTransactions", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("multi discard without watch", async () => {
    let foo: number | null = null;

    await expect(r().multi(() => (foo = 1))).rejects.toThrow(CannotDistribute);

    expect(foo).toBeNull();

    await expect(r().discard()).rejects.toThrow(CannotDistribute);
  });

  it("watch unwatch without clustering", async () => {
    await expect(r().watch("foo", "bar")).rejects.toThrow(CannotDistribute);

    await r().watch(
      "{qux}foo",
      "{qux}bar",
      block(async () => {
        expect(() => r().get("{baz}foo")).toThrow(CannotDistribute);

        await r().unwatch();
      }),
    );

    await expect(r().unwatch()).rejects.toThrow(CannotDistribute);
  });

  it("watch with exception", async () => {
    await expect(
      r().watch(
        "{qux}foo",
        "{qux}bar",
        block(() => {
          throw new StandardError("woops");
        }),
      ),
    ).rejects.toThrow(StandardError);

    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch unwatch", async () => {
    expect(await r().watch("{qux}foo", "{qux}bar")).toBe("OK");
    expect(await r().unwatch()).toBe("OK");
  });

  it("watch multi with block", async () => {
    await r().set("{qux}baz", 1);

    await r().watch(
      "{qux}foo",
      "{qux}bar",
      "{qux}baz",
      block(async () => {
        expect(await r().get("{qux}baz")).toBe("1");

        const result = await r().multi((transaction) => {
          transaction.incrby("{qux}foo", 3);
          transaction.incrby("{qux}bar", 6);
          transaction.incrby("{qux}baz", 9);
        });

        expect(result).toEqual([3, 6, 10]);
      }),
    );

    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch without block then multi", async () => {
    await r().watch("{qux}foo");
    const result = await r().multi((transaction) => {
      transaction.set("{qux}foo", 1);
    });

    expect(result).toEqual(["OK"]);

    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch multi then explicit unwatch", async () => {
    await r().watch("{qux}foo");
    await r().multi((transaction) => {
      transaction.set("{qux}foo", 1);
    });

    expect(await r().set("{other}baz", 1)).toBe("OK");
    expect(await r().unwatch()).toBe("OK");

    await expect(r().unwatch()).rejects.toThrow(CannotDistribute);
  });

  it("watch block multi then explicit unwatch", async () => {
    await r().watch(
      "{qux}foo",
      block(() =>
        r().multi((transaction) => {
          transaction.set("{qux}foo", 1);
        }),
      ),
    );

    expect(await r().unwatch()).toBe("OK");
  });

  it("watch then two multi", async () => {
    await r().watch("{qux}foo");
    await r().multi((transaction) => {
      transaction.set("{qux}foo", 1);
    });

    const result = await r().multi((transaction) => {
      transaction.incr("{qux}foo");
    });

    expect(result).toEqual([2]);
  });

  it("watch then empty multi", async () => {
    await r().watch("{qux}foo");
    let result = await r().multi(() => {});

    expect(result).toEqual([]);

    await r().set("{qux}foo", 1);
    await r().watch("{qux}bar");
    result = await r().multi((transaction) => {
      transaction.set("{qux}bar", 1);
    });

    expect(result).toEqual(["OK"]);
  });

  it("watch then multi with failing command", async () => {
    await r().set("{qux}str", "a");
    await r().watch("{qux}foo");

    await expect(
      r().multi((transaction) => {
        transaction.incr("{qux}str");
      }),
    ).rejects.toThrow(CommandError);

    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch then multi with exception in block", async () => {
    await r().watch("{qux}foo");

    await expect(
      r().multi((transaction) => {
        transaction.set("{qux}foo", 1);
        throw new RuntimeError("woops");
      }),
    ).rejects.toThrow(RuntimeError);

    const redis = new Redis(OPTIONS);
    await redis.set("{qux}foo", 2);
    await redis.close();
    const result = await r().watch(
      "{qux}foo",
      block(() =>
        r().multi((transaction) => {
          transaction.set("{qux}foo", 3);
        }),
      ),
    );

    expect(result).toEqual(["OK"]);
    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch then multi with connection error in block", async () => {
    await r().watch("{qux}foo");

    await expect(
      r().multi((transaction) => {
        transaction.set("{qux}foo", 1);
        throw new ConnectionError("woops");
      }),
    ).rejects.toThrow(ConnectionError);

    const redis = new Redis(OPTIONS);
    await redis.set("{qux}foo", 2);
    await redis.close();
    const result = await r().watch(
      "{qux}foo",
      block(() =>
        r().multi((transaction) => {
          transaction.set("{qux}foo", 3);
        }),
      ),
    );

    expect(result).toEqual(["OK"]);
  });

  it("watch then multi keeps block error when unwatch fails", async () => {
    await r().watch("{qux}foo");
    vi.spyOn(r().nodeFor("{qux}foo"), "unwatch").mockRejectedValue(
      new ConnectionError("unwatch failed"),
    );

    let error: Error | undefined;
    await expect(
      r()
        .multi((transaction) => {
          transaction.set("{qux}foo", 1);
          throw new RuntimeError("woops");
        })
        .catch((e: Error) => {
          error = e;
          throw e;
        }),
    ).rejects.toThrow(RuntimeError);

    expect(error!.message).toBe("woops");
    expect(await r().set("{other}baz", 1)).toBe("OK");
  });

  it("watch block with exception after watching another node", async () => {
    await assertUnwatchesOtherNodeAfter(RuntimeError);
  });

  it("watch block with connection error after watching another node", async () => {
    await assertUnwatchesOtherNodeAfter(ConnectionError);
  });

  it("watch block with connection error in nested watch block", async () => {
    await assertUnwatchesOtherNodeAfter(ConnectionError, { nested: true });
  });

  async function assertUnwatchesOtherNodeAfter(
    errorClass: new (message: string) => Error,
    { nested = false } = {},
  ): Promise<void> {
    const redis = await RedisDistributed.new(
      [`redis://127.0.0.1:${PORT}/14`, ...NODES],
      t._formatOptions({ protocol: PROTOCOL }),
    );
    const first = "{qux}foo";
    let otherTag: string;
    let otherDb: number | null = null;

    try {
      otherTag = Array.from({ length: 100 }, (_, i) => `{tag${i + 1}}foo`).find(
        (key) => redis.nodeFor(key).id !== redis.nodeFor(first).id,
      )!;
      otherDb = redis.nodeFor(otherTag)._client.db;
      await expect(
        redis.watch(
          first,
          block(async () => {
            await redis.multi((transaction) => {
              transaction.set(first, 1);
            });
            if (nested) {
              await redis.watch(
                otherTag,
                block(() => {
                  throw new errorClass("woops");
                }),
              );
            } else {
              await redis.watch(otherTag);
              throw new errorClass("woops");
            }
          }),
        ),
      ).rejects.toThrow(errorClass);

      const other = new Redis({ ...OPTIONS, db: otherDb });
      await other.set(otherTag, 2);
      await other.close();
      const result = await redis.watch(
        otherTag,
        block(() =>
          redis.multi((transaction) => {
            transaction.set(otherTag, 3);
          }),
        ),
      );

      expect(result).toEqual(["OK"]);
    } finally {
      if (otherDb != null) {
        const other = new Redis({ ...OPTIONS, db: otherDb });
        await other.del(otherTag!);
        await other.close();
      }
      await redis.close();
    }
  }
});
