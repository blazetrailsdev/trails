import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newClient } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsGeo", () => {
  let r: Redis;

  beforeEach(async () => {
    r = newClient();
    await r.flushdb();

    const addedItemsCount = await r.geoadd(
      "Sicily",
      13.361389,
      38.115556,
      "Palermo",
      15.087269,
      37.502669,
      "Catania",
    );
    expect(addedItemsCount).toBe(2);
  });

  afterEach(() => r.close());

  it("geoadd with array params", async () => {
    const addedItemsCount = await r.geoadd("SicilyArray", [
      13.361389,
      38.115556,
      "Palermo",
      15.087269,
      37.502669,
      "Catania",
    ]);
    expect(addedItemsCount).toBe(2);
  });

  it("geoadd with ch option", async () => {
    const changed = await r.geoadd("Sicily", 14, 38, "Palermo", 2.349014, 48.864716, "Paris", {
      ch: true,
    });
    expect(changed).toBe(2);
  });

  it("geoadd with both nx and xx", () => {
    expect(() => r.geoadd("Sicily", 14, 38, "Palermo", { nx: true, xx: true })).toThrow(
      ArgumentError,
    );
  });

  it("geodist", async () => {
    const distinationInMeters = await r.geodist("Sicily", "Palermo", "Catania");
    expect(distinationInMeters).toBe("166274.1516");

    const distinationInFeet = await r.geodist("Sicily", "Palermo", "Catania", "ft");
    expect(distinationInFeet).toBe("545518.8700");
  });

  it("geodist with nonexistant location", async () => {
    const distination = await r.geodist("Sicily", "Palermo", "Rome");
    expect(distination).toBeNull();
  });

  it("geohash", async () => {
    const geohash = await r.geohash("Sicily", "Palermo");
    expect(geohash).toEqual(["sqc8b49rny0"]);

    const geohashes = await r.geohash("Sicily", ["Palermo", "Catania"]);
    expect(geohashes).toEqual(["sqc8b49rny0", "sqdtr74hyu0"]);
  });

  it("geohash with nonexistant location", async () => {
    const geohashes = await r.geohash("Sicily", ["Palermo", "Rome"]);
    expect(geohashes).toEqual(["sqc8b49rny0", null]);
  });
});
