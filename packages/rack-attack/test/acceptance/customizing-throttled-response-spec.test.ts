import { get, lastResponse } from "../spec-helper.js";
import { withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { silenceWarnings } from "@blazetrails/activesupport/core-ext/kernel/reporting";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack } from "../../lib/index.js";
import type { ThrottleData } from "../../lib/attack/throttle.js";

describe("Customizing throttled response", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new MemoryStore());

    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);
  });

  it("can be customized", async () => {
    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(429);

      Attack.throttledResponder = (_req) => [503, {}, ["Throttled"]];

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(503);
      expect(lastResponse().body).toEqual("Throttled");
    });
  });

  it("exposes match data", async () => {
    let matched: unknown = null;
    let matchType: unknown = null;
    let matchData: ThrottleData | null = null;
    let matchDiscriminator: unknown = null;

    Attack.throttledResponder = (req) => {
      matched = req.env["rack.attack.matched"];
      matchType = req.env["rack.attack.match_type"];
      matchData = req.env["rack.attack.match_data"];
      matchDiscriminator = req.env["rack.attack.match_discriminator"];

      return [429, {}, ["Throttled"]];
    };

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(matched).toEqual("by ip");
      expect(matchType).toEqual("throttle");
      expect(matchData!.period).toEqual(60);
      expect(matchData!.limit).toEqual(1);
      expect(matchData!.count).toEqual(2);
      expect(matchDiscriminator).toEqual("1.2.3.4");

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(matchData!.count).toEqual(3);
    });
  });

  it("supports old style", async () => {
    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(429);

      silenceWarnings(() => {
        Attack.throttledResponse = (_req) => [503, {}, ["Throttled"]];
      });

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(503);
      expect(lastResponse().body).toEqual("Throttled");
    });
  });
});
