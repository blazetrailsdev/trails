import { Client } from "../helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestPersistenceControlCommands", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());
  it("save", async () => {
    await t.redisMock({ save: () => "+SAVE" }, async (redis) => {
      expect(await redis.save()).toBe("SAVE");
    });
  });

  it("bgsave", async () => {
    await t.redisMock({ bgsave: () => "+BGSAVE" }, async (redis) => {
      expect(await redis.bgsave()).toBe("BGSAVE");
    });
  });

  it("lastsave", async () => {
    await t.redisMock({ lastsave: () => "+LASTSAVE" }, async (redis) => {
      expect(await redis.lastsave()).toBe("LASTSAVE");
    });
  });
});
