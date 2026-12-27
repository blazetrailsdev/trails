import { Client } from "../helper.js";
import { Streams } from "../lint/streams.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe.runIf(process.env.REDIS_URL)("TestCommandsOnStreams", () => {
  const t = new Client();
  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  Streams(t);
  it("xautoclaim tolerates the two element reply of redis 6 2", async () => {
    const commands = {
      xautoclaim: () => ["0-0", [["0-1", ["f", "v1"]], null, ["0-3", ["f", "v3"]]]],
    };

    await t.redisMock(commands, async (redis) => {
      const actual = await redis.xautoclaim("s1", "g1", "c1", 0, "0-0");

      expect(actual["next"]).toBe("0-0");
      expect(actual["entries"]).toEqual([
        ["0-1", { f: "v1" }],
        ["0-3", { f: "v3" }],
      ]);
      expect(actual["deleted"]).toEqual([]);
    });
  });

  it("xautoclaim with justid tolerates the two element reply of redis 6 2", async () => {
    const commands = { xautoclaim: () => ["0-0", ["0-1", "0-3"]] };

    await t.redisMock(commands, async (redis) => {
      const actual = await redis.xautoclaim("s1", "g1", "c1", 0, "0-0", { justid: true });

      expect(actual["next"]).toBe("0-0");
      expect(actual["entries"]).toEqual(["0-1", "0-3"]);
      expect(actual["deleted"]).toEqual([]);
    });
  });
});
