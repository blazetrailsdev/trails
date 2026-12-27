import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { Hashes } from "../lint/hashes.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnHashes", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Hashes(t, ["mapped hmget in a pipeline returns hash"]);

  it("mapped hmget in a pipeline returns hash", async () => {
    await expect(async () => {
      await r().hset("foo", "f1", "s1");
      await r().hset("foo", "f2", "s2");

      await r().pipelined(
        (pipeline: { mappedHmget(key: string, ...fields: string[]): unknown }) => {
          pipeline.mappedHmget("foo", "f1", "f2");
        },
      );
    }).rejects.toThrow(CannotDistribute);
  });
});
