import { Redis } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, PROTOCOL } from "../helper.js";
import { SortedSets } from "../lint/sorted-sets.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnSortedSets", () => {
  const t = new Client();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  SortedSets(t);

  const nanReply = () => (PROTOCOL === 3 ? ",nan\r\n" : "$3\r\nnan\r\n");

  it("floatify handles nan", () => {
    expect(Number.isNaN(Redis.Commands.Floatify("nan"))).toBeTruthy();
    expect(Number.isNaN(Redis.Commands.Floatify(NaN))).toBeTruthy();
    expect(Redis.Commands.Floatify("inf")).toBe(Infinity);
  });

  it("zscore with a nan reply", async () => {
    await t.redisMock({ zscore: () => nanReply() }, async (redis) => {
      expect(Number.isNaN(await redis.zscore("foo", "s1"))).toBeTruthy();
    });
  });

  it("zincrby with a nan reply", async () => {
    await t.redisMock({ zincrby: () => nanReply() }, async (redis) => {
      expect(Number.isNaN(await redis.zincrby("foo", 1, "s1"))).toBeTruthy();
    });
  });

  it("zrange with scores with a nan reply", async () => {
    const reply =
      PROTOCOL === 3 ? "*1\r\n*2\r\n$2\r\ns1\r\n,nan\r\n" : "*2\r\n$2\r\ns1\r\n$3\r\nnan\r\n";

    await t.redisMock({ zrange: () => reply }, async (redis) => {
      const [member, score] = (
        (await redis.zrange("foo", 0, -1, { withScores: true })) as [string, number][]
      )[0];

      expect(member).toBe("s1");
      expect(Number.isNaN(score)).toBeTruthy();
    });
  });
});
