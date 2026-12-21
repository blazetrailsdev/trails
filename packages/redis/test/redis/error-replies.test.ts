import type { Redis } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestErrorReplies", () => {
  const t = new Client();
  let r: Redis;

  beforeEach(async (context) => {
    await t.setup(context);
    r = t.r;
  });

  afterEach(() => t.teardown());

  async function withReconnectionCheck(block: (r: Redis) => Promise<unknown>): Promise<void> {
    const before = await r.client("id");
    try {
      await block(r);
    } finally {
      const after = await r.client("id");
      expect(after).toBe(before);
    }
  }

  it("error reply for single command", async () => {
    let ex: Error | undefined;
    await withReconnectionCheck(async () => {
      try {
        await (r as unknown as { unknownCommand(): Promise<unknown> }).unknownCommand();
      } catch (error) {
        ex = error as Error;
      }
    });
    expect(/unknown command/i.test(ex!.message)).toBeTruthy();
  });

  it("raise first error reply in pipeline", async () => {
    let ex: Error | undefined;
    await withReconnectionCheck(async () => {
      try {
        await r.pipelined((pipeline) => {
          pipeline.set("foo", "s1");
          pipeline.incr("foo");
          pipeline.lpush("foo", "value");
        });
      } catch (error) {
        ex = error as Error;
      }
    });
    expect(/not an integer/i.test(ex!.message)).toBeTruthy();
  });
});
