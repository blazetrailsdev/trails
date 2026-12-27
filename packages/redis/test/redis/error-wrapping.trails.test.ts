import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { Redis } from "@blazetrails/redis";
import { OPTIONS } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("error translation", () => {
  let r: Redis | null = null;

  afterEach(async () => {
    await r?.close();
    r = null;
  });

  it("raises an error from the block unchanged", async () => {
    r = new Redis(OPTIONS);
    await expect(r.pipelined(() => readFileSync("/nope"))).rejects.toMatchObject({
      code: "ENOENT",
      syscall: "open",
    });
  });

  it("reconnects after close without spending a reconnect attempt", async () => {
    r = new Redis({ ...OPTIONS, reconnectAttempts: 0 });
    await r.ping();
    await r.close();
    expect(await r.ping()).toBe("PONG");
  });
});
