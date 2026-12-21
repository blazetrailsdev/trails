import { Redis } from "@blazetrails/redis";
import { describe, expect, it } from "vitest";
import { OPTIONS } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestThreadSafety", () => {
  it("thread safety", async () => {
    const redis = new Redis(OPTIONS);
    try {
      await redis.set("foo", 1);
      await redis.set("bar", 2);

      const sample = 100;

      const t1 = Promise.all(Array.from({ length: sample }, () => redis.get("foo")));

      const t2 = Promise.all(Array.from({ length: sample }, () => redis.get("bar")));

      const [foos, bars] = await Promise.all([t1, t2]);

      expect([...new Set(foos)]).toEqual(["1"]);
      expect([...new Set(bars)]).toEqual(["2"]);
    } finally {
      await redis.close();
    }
  });
});
