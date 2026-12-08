import { get } from "../spec-helper.js";
import { Notifications } from "@blazetrails/activesupport";
import { describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("#track", () => {
  it("notifies when track block returns true", async () => {
    const notifications: Payload[] = [];

    Attack.track("ip 1.2.3.4", (request) => request.ip === "1.2.3.4");

    Notifications.subscribe(
      "track.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(notifications.length === 0).toBeTruthy();

    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(notifications.length).toEqual(1);
    const notification = notifications.pop()!;
    expect(notification.request.env["rack.attack.matched"]).toEqual("ip 1.2.3.4");
    expect(notification.request.env["rack.attack.match_type"]).toEqual("track");
  });
});
