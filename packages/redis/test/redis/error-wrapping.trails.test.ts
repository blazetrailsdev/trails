import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Redis } from "@blazetrails/redis";
import { newClient } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("error translation", () => {
  let r: Redis | null = null;

  afterEach(async () => {
    await r?.close();
    r = null;
  });

  it("raises an error from the block unchanged", async () => {
    r = newClient();
    await expect(r.pipelined(() => readFileSync("/nope"))).rejects.toMatchObject({
      code: "ENOENT",
      syscall: "open",
    });
  });
});
