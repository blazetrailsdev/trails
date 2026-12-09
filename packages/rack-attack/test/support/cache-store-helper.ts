import { get, lastResponse } from "../spec-helper.js";
import { withinSamePeriod } from "./freeze-time-helper.js";
import type {} from "@blazetrails/vitest-matchers";
import { Time } from "@blazetrails/date";
import { expect, it } from "vitest";

import { Allow2Ban, Attack, Fail2Ban } from "../../lib/index.js";

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export function itWorksForCacheBackedFeatures(options: {
  fetchFromStore: (key: string) => unknown;
}): void {
  const fetchFromStore = options.fetchFromStore;

  it("works for throttle", async () => {
    Attack.throttle("by ip", { limit: 1, period: 60 }, (request) => request.ip);

    await withinSamePeriod(async () => {
      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(200);

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
      expect(lastResponse().status).toEqual(429);
    });
  });

  it("works for fail2ban", async () => {
    Attack.blocklist("fail2ban pentesters", (request) =>
      Fail2Ban.filter(request.ip, { maxretry: 2, findtime: 30, bantime: 60 }, () =>
        request.path.includes("private-place"),
      ),
    );

    await withinSamePeriod(async () => {
      await get("/");
      expect(lastResponse().status).toEqual(200);

      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/private-place");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });
  });

  it("works for allow2ban", async () => {
    Attack.blocklist("allow2ban pentesters", (request) =>
      Allow2Ban.filter(request.ip, { maxretry: 2, findtime: 30, bantime: 60 }, () =>
        request.path.includes("scarce-resource"),
      ),
    );

    await withinSamePeriod(async () => {
      await get("/");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });
  });

  it("doesn't leak keys", async () => {
    Attack.throttle("by ip", { limit: 1, period: 1 }, (request) => request.ip);

    let key: string | null = null;

    await withinSamePeriod(async () => {
      key = `rack::attack:${Time.now().toI()}:by ip:1.2.3.4`;

      await get("/", {}, { REMOTE_ADDR: "1.2.3.4" });
    });

    expect(await fetchFromStore(key!)).toBeRubyTruthy();

    await sleep(2.1);

    expect(await fetchFromStore(key!)).toBeNull();
  });
}
