import "./spec-helper.js";
import { withinSamePeriod } from "./support/freeze-time-helper.js";
import { Duration, MemoryStore } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Fail2Ban } from "../lib/index.js";

describe("Rack::Attack.Fail2Ban", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new MemoryStore());
  });

  it("accepts a Duration for findtime and bantime", async () => {
    const options = { findtime: Duration.minutes(10), bantime: Duration.minutes(5), maxretry: 2 };

    await withinSamePeriod(async () => {
      expect(await Fail2Ban.filter("1.2.3.4", options, () => true)).toBe(true);
      expect(await Fail2Ban.isBanned("1.2.3.4")).toBe(false);

      expect(await Fail2Ban.filter("1.2.3.4", options, () => true)).toBe(true);
      expect(await Fail2Ban.isBanned("1.2.3.4")).toBe(true);
    });
  });
});
