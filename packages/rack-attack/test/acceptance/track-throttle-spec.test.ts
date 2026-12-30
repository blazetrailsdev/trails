import { get, lastResponse } from "../spec-helper.js";
import { timeTravel, withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("#track with throttle-ish options", () => {
  it("notifies when throttle goes over the limit without actually throttling requests", async () => {
    const notifications: Payload[] = [];

    await (await Attack.cache()).setStore(new MemoryStore());

    Attack.track("by ip", { limit: 1, period: 60 }, (request) => request.ip);

    Notifications.subscribe(
      "track.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(notifications.length === 0).toBeTruthy();

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

      expect(notifications.length === 0).toBeTruthy();

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(notifications.length).toEqual(1);
      const notification = notifications.pop()!;
      expect(notification.request.env["rack.attack.matched"]).toEqual("by ip");
      expect(notification.request.env["rack.attack.match_type"]).toEqual("track");

      expect(lastResponse().status).toEqual(200);
    });

    await timeTravel(60, async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(notifications.length === 0).toBeTruthy();

      expect(lastResponse().status).toEqual(200);
    });
  });
});
