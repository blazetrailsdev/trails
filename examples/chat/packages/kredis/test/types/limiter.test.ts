import { beforeEach, describe, expect, it } from "vitest";
import { Kredis } from "../../lib/kredis.js";
import type { Limiter } from "../../lib/types/limiter.js";
import { stubRedisDown, times } from "../test-helper.js";

describe("LimiterTest", () => {
  let limiter: Limiter;

  beforeEach(async () => {
    limiter = await Kredis.limiter("mylimit", { limit: 5 });
  });

  it("exceeded after limit is reached", async () => {
    await times(4, async () => {
      await limiter.poke();
      expect(await limiter.isExceeded()).toBeFalsy();
    });

    await limiter.poke();
    expect(await limiter.isExceeded()).toBeTruthy();
  });

  it("never exceeded when redis is down", async () => {
    await stubRedisDown(limiter, async () => {
      await times(10, async () => {
        await limiter.poke();
        expect(await limiter.isExceeded()).toBeFalsy();
      });
    });
  });
});
