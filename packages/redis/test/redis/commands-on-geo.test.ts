import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client, PROTOCOL } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestCommandsGeo", () => {
  const t = new Client();
  const r = () => t.r;
  let version: Awaited<ReturnType<Client["version"]>>;

  beforeEach(async (context) => {
    await t.setup(context);
    version = await t.version();

    const addedItemsCount = await r().geoadd(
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
  afterEach(() => t.teardown());

  function coordinatesCatania(): unknown[] {
    const strings = version.greaterThanOrEqual("8.0")
      ? ["15.087267458438873", "37.50266842333162"]
      : ["15.08726745843887329", "37.50266842333162032"];
    return PROTOCOL === 3 ? strings.map(Number) : strings;
  }

  function coordinatesPalermo(): unknown[] {
    const strings = version.greaterThanOrEqual("8.0")
      ? ["13.361389338970184", "38.1155563954963"]
      : ["13.36138933897018433", "38.11555639549629859"];
    return PROTOCOL === 3 ? strings.map(Number) : strings;
  }

  it("geoadd with array params", async () => {
    const addedItemsCount = await r().geoadd("SicilyArray", [
      13.361389,
      38.115556,
      "Palermo",
      15.087269,
      37.502669,
      "Catania",
    ]);
    expect(addedItemsCount).toBe(2);
  });

  it("geoadd with nx option", () =>
    t.targetVersion("6.2", async () => {
      let added = await r().geoadd("Sicily", 14, 38, "Palermo", { nx: true });
      expect(added).toBe(0);
      expect(await r().geopos("Sicily", "Palermo")).toEqual([coordinatesPalermo()]);

      added = await r().geoadd("Sicily", 2.349014, 48.864716, "Paris", { nx: true });
      expect(added).toBe(1);
    }));

  it("geoadd with xx option", () =>
    t.targetVersion("6.2", async () => {
      const added = await r().geoadd("Sicily", 2.349014, 48.864716, "Paris", { xx: true });
      expect(added).toBe(0);
      expect(await r().geopos("Sicily", "Paris")).toEqual([null]);

      await r().geoadd("Sicily", 14, 38, "Palermo", { xx: true });
      expect(await r().geopos("Sicily", "Palermo")).not.toEqual([coordinatesPalermo()]);
    }));

  it("geoadd with ch option", () =>
    t.targetVersion("6.2", async () => {
      const changed = await r().geoadd("Sicily", 14, 38, "Palermo", 2.349014, 48.864716, "Paris", {
        ch: true,
      });
      expect(changed).toBe(2);
    }));

  it("geoadd with both nx and xx", () => {
    expect(() => r().geoadd("Sicily", 14, 38, "Palermo", { nx: true, xx: true })).toThrow(
      ArgumentError,
    );
  });

  it("georadius with same params", async () => {
    await r().geoadd("Chad", 15, 15, "Kanem");
    const nearestCities = await r().georadius("Chad", 15, 15, 15, "km", { sort: "asc" });
    expect(nearestCities).toEqual(["Kanem"]);
  });

  it("georadius with sort", async () => {
    const nearestCities = await r().georadius("Sicily", 15, 37, 200, "km", { sort: "asc" });
    expect(nearestCities).toEqual(["Catania", "Palermo"]);

    const farthestCities = await r().georadius("Sicily", 15, 37, 200, "km", { sort: "desc" });
    expect(farthestCities).toEqual(["Palermo", "Catania"]);
  });

  it("georadius with count", async () => {
    const city = await r().georadius("Sicily", 15, 37, 200, "km", { count: 1 });
    expect(city).toEqual(["Catania"]);
  });

  it("georadius with options count sort", async () => {
    const city = await r().georadius("Sicily", 15, 37, 200, "km", {
      sort: "desc",
      options: "WITHDIST",
      count: 1,
    });
    expect(city).toEqual([["Palermo", "190.4424"]]);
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

  it("georadiusbymember with sort", async () => {
    const nearestCities = await r().georadiusbymember("Sicily", "Catania", 200, "km", {
      sort: "asc",
    });
    expect(nearestCities).toEqual(["Catania", "Palermo"]);

    const farthestCities = await r().georadiusbymember("Sicily", "Catania", 200, "km", {
      sort: "desc",
    });
    expect(farthestCities).toEqual(["Palermo", "Catania"]);
  });

  it("georadiusbymember with count", async () => {
    const city = await r().georadiusbymember("Sicily", "Catania", 200, "km", { count: 1 });
    expect(city).toEqual(["Catania"]);
  });

  it("georadiusbymember with options count sort", async () => {
    const city = await r().georadiusbymember("Sicily", "Catania", 200, "km", {
      sort: "desc",
      options: "WITHDIST",
      count: 1,
    });
    expect(city).toEqual([["Palermo", "166.2742"]]);
  });

  it("georadiusbymember with count any", () =>
    t.targetVersion("6.2", async () => {
      const cities = (await r().georadiusbymember("Sicily", "Catania", 200, "km", {
        count: 1,
        countAny: true,
      })) as string[];
      expect(cities.length).toBe(1);
      expect(["Catania", "Palermo"]).toContain(cities[0]);
    }));

  it("geopos", async () => {
    const location = await r().geopos("Sicily", "Catania");
    expect(location).toEqual([coordinatesCatania()]);

    const locations = await r().geopos("Sicily", ["Palermo", "Catania"]);
    expect(locations).toEqual([coordinatesPalermo(), coordinatesCatania()]);
  });

  it.skipIf(PROTOCOL !== 2)("geopos returns string coordinates on resp2", async () => {
    const [lon, lat] = ((await r().geopos("Sicily", "Catania")) as unknown[][])[0];
    expect(lon).toBeExactInstanceOf(String);
    expect(lat).toBeExactInstanceOf(String);
    expect(Number(lon)).toBeWithinDelta(15.0872, 0.001);
    expect(Number(lat)).toBeWithinDelta(37.5026, 0.001);
  });

  it.skipIf(PROTOCOL !== 3)("geopos returns float coordinates on resp3", async () => {
    const [lon, lat] = ((await r().geopos("Sicily", "Catania")) as unknown[][])[0];
    expect(lon).toBeExactInstanceOf(Number);
    expect(lat).toBeExactInstanceOf(Number);
    expect(lon as number).toBeWithinDelta(15.0872, 0.001);
    expect(lat as number).toBeWithinDelta(37.5026, 0.001);
  });

  it("geopos nonexistant location", async () => {
    const location = await r().geopos("Sicily", "Rome");
    expect(location).toEqual([null]);

    const locations = await r().geopos("Sicily", ["Rome", "Catania"]);
    expect(locations).toEqual([null, coordinatesCatania()]);
  });

  it("geodist", async () => {
    const distinationInMeters = await r().geodist("Sicily", "Palermo", "Catania");
    expect(distinationInMeters).toBe("166274.1516");

    const distinationInFeet = await r().geodist("Sicily", "Palermo", "Catania", "ft");
    expect(distinationInFeet).toBe("545518.8700");
  });

  it("geodist with nonexistant location", async () => {
    const distination = await r().geodist("Sicily", "Palermo", "Rome");
    expect(distination).toBeNull();
  });

  it("geohash", async () => {
    const geohash = await r().geohash("Sicily", "Palermo");
    expect(geohash).toEqual(["sqc8b49rny0"]);

    const geohashes = await r().geohash("Sicily", ["Palermo", "Catania"]);
    expect(geohashes).toEqual(["sqc8b49rny0", "sqdtr74hyu0"]);
  });

  it("geohash with nonexistant location", async () => {
    const geohashes = await r().geohash("Sicily", ["Palermo", "Rome"]);
    expect(geohashes).toEqual(["sqc8b49rny0", null]);
  });

  it("geosearch with frommember", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        frommember: "Catania",
        byradius: [200, "km"],
        sort: "asc",
      });
      expect(members).toEqual(["Catania", "Palermo"]);
    }));

  it("geosearch with fromlonlat", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
      });
      expect(members).toEqual(["Catania", "Palermo"]);
    }));

  it("geosearch with byradius", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [100, "km"],
      });
      expect(members).toEqual(["Catania"]);
    }));

  it("geosearch with bybox", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        bybox: [400, 400, "km"],
        sort: "asc",
      });
      expect(members).toEqual(["Catania", "Palermo"]);
    }));

  it("geosearch with sort", () =>
    t.targetVersion("6.2", async () => {
      const nearest = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
      });
      expect(nearest).toEqual(["Catania", "Palermo"]);

      const farthest = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "desc",
      });
      expect(farthest).toEqual(["Palermo", "Catania"]);
    }));

  it("geosearch with count", () =>
    t.targetVersion("6.2", async () => {
      const members = await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
        count: 1,
      });
      expect(members).toEqual(["Catania"]);
    }));

  it("geosearch with count any", () =>
    t.targetVersion("6.2", async () => {
      const members = (await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        count: 1,
        countAny: true,
      })) as unknown[];
      expect(members.length).toBe(1);
    }));

  it("geosearch with withcoord withdist withhash", () =>
    t.targetVersion("6.2", async () => {
      const result = (await r().geosearch("Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
        withcoord: true,
        withdist: true,
        withhash: true,
      })) as unknown[][];
      expect(result.length).toBe(2);

      const catania = result[0];
      expect(catania[0]).toBe("Catania");
      expect(catania[1]).toBe("56.4413");
      expect(catania[2]).toBeExactInstanceOf(Number);
      expect(catania[3]).toEqual(coordinatesCatania());

      const palermo = result[1];
      expect(palermo[0]).toBe("Palermo");
      expect(palermo[1]).toBe("190.4424");
      expect(palermo[2]).toBeExactInstanceOf(Number);
      expect(palermo[3]).toEqual(coordinatesPalermo());
    }));

  it.skipIf(PROTOCOL !== 2)("geosearch withcoord returns string coordinates on resp2", async () => {
    await t.targetVersion("6.2", async () => {
      const [, coord] = (
        (await r().geosearch("Sicily", {
          fromlonlat: [15, 37],
          byradius: [200, "km"],
          sort: "asc",
          withcoord: true,
        })) as unknown[][]
      )[0] as [unknown, unknown[]];
      expect(coord[0]).toBeExactInstanceOf(String);
      expect(coord[1]).toBeExactInstanceOf(String);
    });
  });

  it.skipIf(PROTOCOL !== 3)("geosearch withcoord returns float coordinates on resp3", async () => {
    await t.targetVersion("6.2", async () => {
      const [, coord] = (
        (await r().geosearch("Sicily", {
          fromlonlat: [15, 37],
          byradius: [200, "km"],
          sort: "asc",
          withcoord: true,
        })) as unknown[][]
      )[0] as [unknown, unknown[]];
      expect(coord[0]).toBeExactInstanceOf(Number);
      expect(coord[1]).toBeExactInstanceOf(Number);
    });
  });

  it("geosearchstore with frommember", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        frommember: "Catania",
        byradius: [200, "km"],
      });
      expect(stored).toBe(2);
      expect(((await r().zrange("dest", 0, -1)) as string[]).sort()).toEqual(
        ["Catania", "Palermo"].sort(),
      );
    }));

  it("geosearchstore with fromlonlat", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
      });
      expect(stored).toBe(2);
      expect(((await r().zrange("dest", 0, -1)) as string[]).sort()).toEqual(
        ["Catania", "Palermo"].sort(),
      );
    }));

  it("geosearchstore with byradius", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        fromlonlat: [15, 37],
        byradius: [100, "km"],
      });
      expect(stored).toBe(1);
      expect(await r().zrange("dest", 0, -1)).toEqual(["Catania"]);
    }));

  it("geosearchstore with bybox", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        fromlonlat: [15, 37],
        bybox: [400, 400, "km"],
      });
      expect(stored).toBe(2);
      expect(((await r().zrange("dest", 0, -1)) as string[]).sort()).toEqual(
        ["Catania", "Palermo"].sort(),
      );
    }));

  it("geosearchstore with sort and count", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        sort: "asc",
        count: 1,
      });
      expect(stored).toBe(1);
      expect(await r().zrange("dest", 0, -1)).toEqual(["Catania"]);
    }));

  it("geosearchstore with storedist", () =>
    t.targetVersion("6.2", async () => {
      const stored = await r().geosearchstore("dest", "Sicily", {
        fromlonlat: [15, 37],
        byradius: [200, "km"],
        storedist: true,
      });
      expect(stored).toBe(2);
      const withScores = (await r().zrange("dest", 0, -1, { withscores: true })) as [
        string,
        number,
      ][];
      expect(withScores[0][0]).toBe("Catania");
      expect(withScores[0][1]).toBeWithinDelta(56.44, 0.01);
      expect(withScores[1][0]).toBe("Palermo");
      expect(withScores[1][1]).toBeWithinDelta(190.44, 0.01);
    }));
});
