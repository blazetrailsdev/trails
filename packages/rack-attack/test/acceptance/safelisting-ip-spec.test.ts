import { get, lastResponse } from "../spec-helper.js";
import { Notifications } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("Safelist an IP", () => {
  let notifications: Payload[];

  beforeEach(() => {
    notifications = [];
    Attack.blocklist("admin", (request) => request.path === "/admin");

    Attack.safelistIp("5.6.7.8");
  });

  it("forbids request if blocklist condition is true and safelist is false", async () => {
    await get("/admin", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);
  });

  it("forbids request if blocklist condition is true and safelist is false (missing IP)", async () => {
    await get("/admin", {}, { REMOTE_ADDR: "" });

    expect(lastResponse().status).toEqual(403);
  });

  it("succeeds if blocklist condition is false and safelist is false", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if blocklist condition is false and safelist is true", async () => {
    await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if both blocklist and safelist conditions are true", async () => {
    await get("/admin", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("notifies when the request is safe", async () => {
    Notifications.subscribe(
      "safelist.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await get("/admin", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
    expect(notifications.length).toEqual(1);
    const notification = notifications.pop()!;
    expect(notification.request.env["rack.attack.match_type"]).toEqual("safelist");
  });
});
