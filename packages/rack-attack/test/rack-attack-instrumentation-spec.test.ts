import { get, lastResponse } from "./spec-helper.js";
import { withinSamePeriod } from "./support/freeze-time-helper.js";
import { Fanout, MemoryStore, Notifications, Subscriber } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack } from "../lib/index.js";

class CustomSubscriber extends Subscriber {
  static notificationCount = 0;

  throttle(_event: unknown): void {
    (this.constructor as typeof CustomSubscriber).notificationCount += 1;
  }
}

describe("Rack::Attack.instrument", () => {
  let period: number;

  beforeEach(async () => {
    period = 60;
    await (await Attack.cache()).setStore(new MemoryStore());
    Attack.throttle("ip/sec", { limit: 1, period }, (req) => req.ip);
  });

  describe("with throttling", () => {
    beforeEach(async () => {
      const notifier = Notifications.notifier;
      Notifications.notifier = new Fanout();
      try {
        CustomSubscriber.attachTo("rack_attack");
        await withinSamePeriod(async () => {
          for (let i = 0; i < 2; i++) await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
        });
      } finally {
        Notifications.notifier = notifier;
      }
    });

    it("should instrument without error", () => {
      expect(lastResponse().status).toEqual(429);
      expect(CustomSubscriber.notificationCount).toEqual(1);
    });
  });
});
