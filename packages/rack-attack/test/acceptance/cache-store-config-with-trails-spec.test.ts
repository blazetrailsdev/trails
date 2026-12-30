import { get, lastResponse } from "../spec-helper.js";
import { withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, MissingStoreError } from "../../lib/index.js";

const top = TopLevel as { Trails?: unknown };

async function stubConst<T>(value: unknown, block: () => Promise<T>): Promise<T> {
  const had = Object.hasOwn(top, "Trails");
  const prev = top.Trails;
  top.Trails = value;
  try {
    return await block();
  } finally {
    if (had) top.Trails = prev;
    else delete top.Trails;
  }
}

describe("Cache store config with Rails", () => {
  beforeEach(() => {
    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);
  });

  it.skipIf(top.Trails !== undefined)("fails when Rails.cache is not set", async () => {
    await stubConst({ cache: null }, async () => {
      await expect(get("/", {}, { REMOTE_ADDR: "1.2.3.4" })).rejects.toThrow(MissingStoreError);
    });
  });

  it("works when Rails.cache is set", async () => {
    await stubConst({ cache: new MemoryStore() }, async () => {
      await withinSamePeriod(async () => {
        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        expect(lastResponse().status).toEqual(200);

        await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

        expect(lastResponse().status).toEqual(429);
      });
    });
  });
});
