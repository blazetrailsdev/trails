import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedSorting", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("sort", async () => {
    await expect(async () => {
      await r().set("foo:1", "s1");
      await r().set("foo:2", "s2");

      await r().rpush("bar", "1");
      await r().rpush("bar", "2");

      await r().sort("bar", { get: "foo:*", limit: [0, 1] });
    }).rejects.toThrow(CannotDistribute);
  });

  it("sort ro", async () => {
    await t.targetVersion("7.0.0", async () => {
      await expect(async () => {
        await r().set("foo:1", "s1");
        await r().rpush("bar", "1");

        await r().sortRo("bar", { get: "foo:*", limit: [0, 1] });
      }).rejects.toThrow(CannotDistribute);
    });
  });
});
