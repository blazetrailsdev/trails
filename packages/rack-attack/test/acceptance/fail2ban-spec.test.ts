import { get, lastResponse } from "../spec-helper.js";
import { timeTravel, withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore, Notifications } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Fail2Ban, type Request } from "../../lib/index.js";
type Payload = { request: Request };

describe("fail2ban", () => {
  let notifications: Payload[];

  beforeEach(async () => {
    notifications = [];
    await (await Attack.cache()).setStore(new MemoryStore());

    Attack.blocklist("fail2ban pentesters", (request) =>
      Fail2Ban.filter(request.ip, { maxretry: 2, findtime: 30, bantime: 60 }, () =>
        request.path.includes("private-place"),
      ),
    );
  });

  it("returns OK for many requests to non filtered path", async () => {
    await get("/");
    expect(lastResponse().status).toEqual(200);

    await get("/");
    expect(lastResponse().status).toEqual(200);
  });

  it("forbids access to private path", async () => {
    await get("/private-place");
    expect(lastResponse().status).toEqual(403);
  });

  it("returns OK for non filtered path if yet not reached maxretry limit", async () => {
    await get("/private-place");
    expect(lastResponse().status).toEqual(403);

    await get("/");
    expect(lastResponse().status).toEqual(200);
  });

  it("forbids all access after reaching maxretry limit", async () => {
    await withinSamePeriod(async () => {
      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });
  });

  it("restores access after bantime elapsed", async () => {
    await withinSamePeriod(async () => {
      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });

    await timeTravel(60, async () => {
      await get("/");

      expect(lastResponse().status).toEqual(200);
    });
  });

  it("does not forbid all access if maxrety condition is met but not within the findtime timespan", async () => {
    await get("/private-place");
    expect(lastResponse().status).toEqual(403);

    await timeTravel(31, async () => {
      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(200);
    });
  });

  it("notifies when the request is blocked", async () => {
    Notifications.subscribe(
      "rack.attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await withinSamePeriod(async () => {
      await get("/");

      expect(lastResponse().status).toEqual(200);
      expect(notifications.length === 0).toBeTruthy();

      await get("/private-place");

      let notification: Payload;
      expect(lastResponse().status).toEqual(403);
      expect(notifications.length).toEqual(1);
      notification = notifications.pop()!;
      expect(notification.request.env["rack.attack.matched"]).toEqual("fail2ban pentesters");
      expect(notification.request.env["rack.attack.match_type"]).toEqual("blocklist");

      await get("/");

      expect(lastResponse().status).toEqual(200);
      expect(notifications.length === 0).toBeTruthy();

      await get("/private-place");

      expect(lastResponse().status).toEqual(403);
      expect(notifications.length).toEqual(1);
      notification = notifications.pop()!;
      expect(notification.request.env["rack.attack.matched"]).toEqual("fail2ban pentesters");
      expect(notification.request.env["rack.attack.match_type"]).toEqual("blocklist");

      await get("/");

      expect(lastResponse().status).toEqual(403);
      expect(notifications.length).toEqual(1);
      notification = notifications.pop()!;
      expect(notification.request.env["rack.attack.matched"]).toEqual("fail2ban pentesters");
      expect(notification.request.env["rack.attack.match_type"]).toEqual("blocklist");
    });
  });
});
