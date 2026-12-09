import { get, itAllowsOkRequests, lastRequest } from "./spec-helper.js";
import { Notifications } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Check, Throttle } from "../lib/index.js";

describe("Rack::Attack.track", () => {
  let notifications: unknown[];

  beforeEach(() => {
    notifications = [];
    Attack.track("everything", (_req) => true);
  });

  itAllowsOkRequests();

  it("should tag the env", async () => {
    await get("/");

    expect(lastRequest().env["rack.attack.matched"]).toEqual("everything");
    expect(lastRequest().env["rack.attack.match_type"]).toEqual("track");
  });

  describe("with a notification subscriber and two tracks", () => {
    beforeEach(async () => {
      Attack.track("homepage", (req) => req.path === "/");

      const local = notifications;
      Notifications.subscribe(
        "track.rack_attack",
        (_name: string, _start: unknown, _finish: unknown, _id: string, payload: unknown) => {
          local.push(payload);
        },
      );

      await get("/");
    });

    it("should notify twice", () => {
      expect(notifications.length).toEqual(2);
    });
  });

  describe("without limit and period options", () => {
    it("should assign the track filter to a Check instance", () => {
      const track = Attack.track("homepage", (req) => req.path === "/");

      expect(track.filter.constructor).toEqual(Check);
    });
  });

  describe("with limit and period options", () => {
    it("should assign the track filter to a Throttle instance", () => {
      const track = Attack.track("homepage", { limit: 10, period: 10 }, (req) => req.path === "/");

      expect(track.filter.constructor).toEqual(Throttle);
    });
  });
});
