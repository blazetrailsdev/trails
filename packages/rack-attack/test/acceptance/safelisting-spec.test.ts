import { get, lastResponse } from "../spec-helper.js";
import { Notifications } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, type Request } from "../../lib/index.js";

type Payload = { request: Request };

describe("#safelist", () => {
  let notifications: Payload[];

  beforeEach(() => {
    notifications = [];
    Attack.blocklist((request) => request.ip === "1.2.3.4");

    Attack.safelist((request) => request.path === "/safe_space");
  });

  it("forbids request if blocklist condition is true and safelist is false", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);
  });

  it("succeeds if blocklist condition is false and safelist is false", async () => {
    await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if blocklist condition is false and safelist is true", async () => {
    await get("/safe_space", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if both blocklist and safelist conditions are true", async () => {
    await get("/safe_space", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(200);
  });

  it("notifies when the request is safe", async () => {
    Notifications.subscribe(
      "rack.attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await get("/safe_space", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(200);
    expect(notifications.length).toEqual(1);
    const notification = notifications.pop()!;
    expect(notification.request.env["rack.attack.matched"]).toBeNull();
    expect(notification.request.env["rack.attack.match_type"]).toEqual("safelist");
  });
});

describe("#safelist with name", () => {
  let notifications: Payload[];

  beforeEach(() => {
    notifications = [];
    Attack.blocklist("block 1.2.3.4", (request) => request.ip === "1.2.3.4");

    Attack.safelist("safe path", (request) => request.path === "/safe_space");
  });

  it("forbids request if blocklist condition is true and safelist is false", async () => {
    await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(403);
  });

  it("succeeds if blocklist condition is false and safelist is false", async () => {
    await get("/", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if blocklist condition is false and safelist is true", async () => {
    await get("/safe_space", {}, { REMOTE_ADDR: "5.6.7.8" });

    expect(lastResponse().status).toEqual(200);
  });

  it("succeeds request if both blocklist and safelist conditions are true", async () => {
    await get("/safe_space", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(200);
  });

  it("notifies when the request is safe", async () => {
    Notifications.subscribe(
      "safelist.rack_attack",
      (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
        notifications.push(payload);
      },
    );

    await get("/safe_space", {}, { REMOTE_ADDR: "1.2.3.4" });

    expect(lastResponse().status).toEqual(200);
    expect(notifications.length).toEqual(1);
    const notification = notifications.pop()!;
    expect(notification.request.env["rack.attack.matched"]).toEqual("safe path");
    expect(notification.request.env["rack.attack.match_type"]).toEqual("safelist");
  });
});
