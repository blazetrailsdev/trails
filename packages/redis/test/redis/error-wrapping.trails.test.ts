import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("error translation", () => {
  const t = new Client();

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("raises an error from the block unchanged", async () => {
    await expect(t.r.pipelined(() => readFileSync("/nope"))).rejects.toMatchObject({
      code: "ENOENT",
      syscall: "open",
    });
  });
});
