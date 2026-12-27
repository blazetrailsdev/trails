import { Redis } from "@blazetrails/redis";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, LOW_TIMEOUT, OPTIONS } from "../helper.js";
import { BlockingCommands } from "../lint/blocking-commands.js";

describe.runIf(process.env.REDIS_URL)("TestBlockingCommands", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  const { mock } = BlockingCommands(t);

  async function assertTakesLongerThanClientTimeout(block: (r: Redis) => unknown): Promise<void> {
    const timeout = LOW_TIMEOUT;
    const delay = timeout * 5;

    await mock({ delay }, async (r) => {
      const t1 = performance.now();
      await block(r);
      const t2 = performance.now();

      expect(delay).toBeLessThanOrEqual((t2 - t1) / 1000);
    });
  }

  it("blmove disable client timeout", () =>
    t.targetVersion("6.2", () =>
      assertTakesLongerThanClientTimeout(async (r) => {
        expect(await r.blmove("foo", "bar", "LEFT", "RIGHT")).toBe("0");
      }),
    ));

  it("blmovem disable client timeout", () =>
    t.targetVersion("8.9", () =>
      assertTakesLongerThanClientTimeout(async (r) => {
        expect(await r.blmovem("foo", "bar", "LEFT", "RIGHT")).toEqual(["0"]);
      }),
    ));

  it("bzmove disable client timeout", () =>
    t.targetVersion("8.11.242", () =>
      assertTakesLongerThanClientTimeout(async (r) => {
        expect(await r.bzmove("foo", "bar")).toEqual([["0", 0.0]]);
      }),
    ));

  it("bzmove unblocks when a member arrives", () =>
    t.targetVersion("8.11.242", async () => {
      const writer = (async () => {
        await rbFSleep(0.1);
        const redis = new Redis(OPTIONS);
        await redis.zadd("foo", 1, "a");
        await redis.close();
      })();

      try {
        expect(await r().bzmove("foo", "bar", { timeout: 2 })).toEqual([["a", 1.0]]);
        expect(await r().zrange("bar", 0, -1, { withScores: true })).toEqual([["a", 1.0]]);
      } finally {
        await writer;
      }
    }));

  it("blmovem unblocks when enough elements arrive", () =>
    t.targetVersion("8.9", async () => {
      const writer = (async () => {
        await rbFSleep(0.1);
        const redis = new Redis(OPTIONS);
        await redis.rpush("foo", ["a", "b"]);
        await redis.close();
      })();

      try {
        expect(
          await r().blmovem("foo", "bar", "LEFT", "RIGHT", {
            timeout: 2,
            exactly: 2,
            order: "BULK",
          }),
        ).toEqual(["a", "b"]);
        expect(await r().lrange("bar", 0, -1)).toEqual(["a", "b"]);
      } finally {
        await writer;
      }
    }));

  it("blpop disable client timeout", () =>
    assertTakesLongerThanClientTimeout(async (r) => {
      expect(await r.blpop("foo")).toEqual(["foo", "0"]);
    }));

  it("brpop disable client timeout", () =>
    assertTakesLongerThanClientTimeout(async (r) => {
      expect(await r.brpop("foo")).toEqual(["foo", "0"]);
    }));

  it("brpoplpush disable client timeout", () =>
    assertTakesLongerThanClientTimeout(async (r) => {
      expect(await r.brpoplpush("foo", "bar")).toBe("0");
    }));

  it("brpoplpush in transaction", async () => {
    const results = await r().multi((transaction) => {
      transaction.brpoplpush("foo", "bar");
      transaction.brpoplpush("foo", "bar", { timeout: 2 });
    });
    expect(results).toEqual([null, null]);
  });

  it("brpoplpush in pipeline", () =>
    mock(undefined, async (r) => {
      const results = await r.pipelined((transaction) => {
        transaction.brpoplpush("foo", "bar");
        transaction.brpoplpush("foo", "bar", { timeout: 2 });
      });
      expect(results).toEqual(["0", "2"]);
    }));
});
