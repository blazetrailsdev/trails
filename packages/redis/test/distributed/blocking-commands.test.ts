import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";
import { BlockingCommands } from "../lint/blocking-commands.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedBlockingCommands", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  BlockingCommands(t);

  it("blmove raises", async () => {
    await t.targetVersion("6.2", async () => {
      await expect(async () => await r().blmove("foo", "bar", "LEFT", "RIGHT")).rejects.toThrow(
        CannotDistribute,
      );
    });
  });

  it("blpop raises", async () => {
    await expect(async () => await r().blpop(["foo", "bar"])).rejects.toThrow(CannotDistribute);
  });

  it("brpop raises", async () => {
    await expect(async () => await r().brpop(["foo", "bar"])).rejects.toThrow(CannotDistribute);
  });

  it("brpoplpush raises", async () => {
    await expect(async () => await r().brpoplpush("foo", "bar")).rejects.toThrow(CannotDistribute);
  });
});
