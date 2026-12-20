import { CannotDistribute } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedCommandsOnGeo", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach(async (context) => {
    await t.setup(context);

    const added = await r().geoadd(
      "Sicily",
      13.361389,
      38.115556,
      "Palermo",
      15.087269,
      37.502669,
      "Catania",
    );
    expect(added).toBe(2);
  });
  afterEach(() => t.teardown());

  it("geoadd with array params", async () => {
    const added = await r().geoadd("SicilyArray", [
      13.361389,
      38.115556,
      "Palermo",
      15.087269,
      37.502669,
      "Catania",
    ]);
    expect(added).toBe(2);
  });

  it("geoadd with nx xx ch options", () =>
    t.targetVersion("6.2", async () => {
      expect(await r().geoadd("Sicily", 14, 38, "Palermo", { nx: true })).toBe(0);
      expect(await r().geoadd("Sicily", 2.349014, 48.864716, "Paris", { ch: true })).toBe(1);
      expect(await r().geoadd("Sicily", 1, 1, "Rome", { xx: true })).toBe(0);
    }));

  it("geohash", async () => {
    expect(await r().geohash("Sicily", ["Palermo", "Catania"])).toEqual([
      "sqc8b49rny0",
      "sqdtr74hyu0",
    ]);
  });

  it("geopos", async () => {
    const location = (await r().geopos("Sicily", "Palermo")) as unknown[][];
    expect(location.length).toBe(1);
    expect(location[0].length).toBe(2);
  });

  it("geodist", async () => {
    expect(await r().geodist("Sicily", "Palermo", "Catania")).toBe("166274.1516");
    expect(await r().geodist("Sicily", "Palermo", "Catania", "km")).toBe("166.2742");
  });

  it("georadius", async () => {
    const nearest = await r().georadius("Sicily", 15, 37, 200, "km", { sort: "asc" });
    expect(nearest).toEqual(["Catania", "Palermo"]);
  });

  it("georadiusbymember", async () => {
    const nearest = await r().georadiusbymember("Sicily", "Catania", 200, "km", { sort: "asc" });
    expect(nearest).toEqual(["Catania", "Palermo"]);
  });

  it("georadius with count any", () =>
    t.targetVersion("6.2", async () => {
      const cities = (await r().georadius("Sicily", 15, 37, 200, "km", {
        count: 1,
        countAny: true,
      })) as string[];
      expect(cities.length).toBe(1);
      expect(["Catania", "Palermo"]).toContain(cities[0]);
    }));

  it("geosearch", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
      });
      expect(members).toEqual(["Catania", "Palermo"]);
    }));

  it("geosearchstore same node", () =>
    t.targetVersion("6.2", async () => {
      await r().geoadd(
        "{tag}.src",
        13.361389,
        38.115556,
        "Palermo",
        15.087269,
        37.502669,
        "Catania",
      );
      const stored = await r().geosearchstore("{tag}.dest", "{tag}.src", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
      });
      expect(stored).toBe(2);
    }));

  it("geosearchstore cross node raises", () =>
    t.targetVersion("6.2", async () => {
      expect(() =>
        r().geosearchstore("dest", "Sicily", { fromlonlat: [15, 37], byradius: [200, "km"] }),
      ).toThrow(CannotDistribute);
    }));
});
