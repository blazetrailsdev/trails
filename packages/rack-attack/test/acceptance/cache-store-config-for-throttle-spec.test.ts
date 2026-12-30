import { get, lastResponse } from "../spec-helper.js";
import { withinSamePeriod } from "../support/freeze-time-helper.js";
import { TopLevel } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, MisconfiguredStoreError, MissingStoreError } from "../../lib/index.js";

describe("Cache store config when throttling without Rails", () => {
  beforeEach(() => {
    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);
  });

  it.skipIf((TopLevel as { Trails?: unknown }).Trails !== undefined)(
    "gives semantic error if no store was configured",
    async () => {
      await expect(get("/", {}, { REMOTE_ADDR: "1.2.3.4" })).rejects.toThrow(MissingStoreError);
    },
  );

  it("gives semantic error if incompatible store was configured", async () => {
    await (await Attack.cache()).setStore({});

    await expect(get("/", {}, { REMOTE_ADDR: "1.2.3.4" })).rejects.toThrow(MisconfiguredStoreError);
  });

  it("works with any object that responds to #increment", async () => {
    const BasicStoreClass = class {
      counts: Record<string, number> = {};

      increment(key: string, _count: number, _options: unknown): number {
        this.counts[key] ??= 0;
        return (this.counts[key] += 1);
      }
    };

    await (await Attack.cache()).setStore(new BasicStoreClass());

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(429);
    });
  });
});
