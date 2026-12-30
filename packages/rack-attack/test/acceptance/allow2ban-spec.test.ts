import { get, lastResponse } from "../spec-helper.js";
import { timeTravel, withinSamePeriod } from "../support/freeze-time-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Allow2Ban } from "../../lib/index.js";

describe("allow2ban", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new MemoryStore());

    Attack.blocklist("allow2ban pentesters", (request) =>
      Allow2Ban.filter(request.ip, { maxretry: 2, findtime: 30, bantime: 60 }, () =>
        request.path.includes("scarce-resource"),
      ),
    );
  });

  it("returns OK for many requests that doesn't match the filter", async () => {
    await get("/");
    expect(lastResponse().status).toEqual(200);

    await get("/");
    expect(lastResponse().status).toEqual(200);
  });

  it("returns OK for first request that matches the filter", async () => {
    await get("/scarce-resource");
    expect(lastResponse().status).toEqual(200);
  });

  it("forbids all access after reaching maxretry limit", async () => {
    await withinSamePeriod(async () => {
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

  it("restores access after bantime elapsed", async () => {
    await withinSamePeriod(async () => {
      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });

    await timeTravel(60, async () => {
      await get("/");

      expect(lastResponse().status).toEqual(200);
    });
  });

  it("does not forbid all access if maxrety condition is met but not within the findtime timespan", async () => {
    await get("/scarce-resource");
    expect(lastResponse().status).toEqual(200);

    await timeTravel(31, async () => {
      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/");
      expect(lastResponse().status).toEqual(200);
    });
  });
});
