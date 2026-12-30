import { get, lastResponse } from "../spec-helper.js";
import { freeze, timeTravel, withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("#throttle", () => {
  let notifications: Payload[];

  beforeEach(async () => {
    notifications = [];
    await (await Attack.cache()).setStore(new MemoryStore());
  });

  it("allows one request per minute by IP", async () => {
    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(429);
      expect(lastResponse().headers["retry-after"] ?? null).toBeNull();
      expect(lastResponse().body).toEqual("Retry later\n");

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

      expect(lastResponse().status).toEqual(200);
    });

    await timeTravel(60, async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);
    });
  });

  it("returns correct Retry-After header if enabled", async () => {
    Attack.throttledResponseRetryAfterHeader = true;

    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);

    await freeze(Time.at(0), async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(200);
    });

    await freeze(Time.at(25), async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().headers["retry-after"]).toEqual("35");
    });
  });

  it("supports limit to be dynamic", async () => {
    const limitProc = (request: Request) => {
      if (request.env["X-APIKey"] === "private-secret") {
        return 2;
      } else {
        return 1;
      }
    };

    Attack.throttle("by ip", { limit: limitProc, period: 60 }, (request) => request.ip);

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(429);

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(429);
    });
  });

  it("supports period to be dynamic", async () => {
    const periodProc = (request: Request) => {
      if (request.env["X-APIKey"] === "private-secret") {
        return 10;
      } else {
        return 30;
      }
    };

    Attack.throttle("by ip", { limit: 1, period: periodProc }, (request) => request.ip);

    await timeTravel(Time.at(0), async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(429);
    });

    await timeTravel(Time.at(10), async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(429);
    });

    await timeTravel(Time.at(30), async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(200);
    });

    await timeTravel(Time.at(0), async () => {
      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(429);
    });

    await timeTravel(Time.at(10), async () => {
      await get("/", {}, { REMOTE_ADDR: "5.6.7.8", "X-APIKey": "private-secret" });
      expect(lastResponse().status).toEqual(200);
    });
  });

  it("notifies when the request is throttled", async () => {
    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);

    Notifications.subscribe(
      "throttle.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

      expect(lastResponse().status).toEqual(200);
      expect(notifications.length === 0).toBeTruthy();

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(200);
      expect(notifications.length === 0).toBeTruthy();

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

      expect(lastResponse().status).toEqual(429);

      expect(notifications.length).toEqual(1);
      const notification = notifications.pop()!;
      expect(notification.request.env["rack.attack.matched"]).toEqual("by ip");
      expect(notification.request.env["rack.attack.match_type"]).toEqual("throttle");
      expect(notification.request.env["rack.attack.match_data"].period).toEqual(60);
      expect(notification.request.env["rack.attack.match_data"].limit).toEqual(1);
      expect(notification.request.env["rack.attack.match_data"].count).toEqual(2);
      expect(notification.request.env["rack.attack.match_discriminator"]).toEqual("1.2.3.4");
    });
  });
});
