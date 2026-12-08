import { get, lastResponse } from "../spec-helper.js";
import { Notifications } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("Blocking an IP subnet", () => {
  let notifications: Payload[];

  beforeEach(() => {
    notifications = [];
    Attack.blocklistIp("1.2.3.4/31");
  });

  it("forbids request if IP is inside the subnet", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);
  });

  it("forbids request for another IP in the subnet", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.5" });

    expect(lastResponse().status).toEqual(403);
  });

  it("succeeds if IP is outside the subnet", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.6" });

    expect(lastResponse().status).toEqual(200);
  });

  it("notifies when the request is blocked", async () => {
    Notifications.subscribe(
      "blocklist.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(notifications.length === 0).toBeTruthy();

    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(notifications.length).toEqual(1);
    const notification = notifications.pop()!;
    expect(notification.request.env["rack.attack.match_type"]).toEqual("blocklist");
  });
});
