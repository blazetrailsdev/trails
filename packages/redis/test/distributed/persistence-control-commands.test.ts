import { Distributed } from "../helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestDistributedPersistenceControlCommands", () => {
  const t = new Distributed();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());
  it("save", async () => {
    await t.redisMock({ save: () => "+SAVE" }, async (redis) => {
      expect(await redis.save()).toEqual(["SAVE"]);
    });
  });

  it("bgsave", async () => {
    await t.redisMock({ bgsave: () => "+BGSAVE" }, async (redis) => {
      expect(await redis.bgsave()).toEqual(["BGSAVE"]);
    });
  });

  it("lastsave", async () => {
    await t.redisMock({ lastsave: () => "+LASTSAVE" }, async (redis) => {
      expect(await redis.lastsave()).toEqual(["LASTSAVE"]);
    });
  });
});
