import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnHashes", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("mapped hmget in a pipeline returns hash", async () => {
    await expect(async () => {
      await r().hset("foo", "f1", "s1");
      await r().hset("foo", "f2", "s2");

      const result = await r().pipelined(
        (pipeline: { mappedHmget(key: string, ...fields: string[]): unknown }) => {
          pipeline.mappedHmget("foo", "f1", "f2");
        },
      );

      expect((result as unknown[])[0]).toEqual({ f1: "s1", f2: "s2" });
    }).rejects.toThrow(CannotDistribute);
  });
});
