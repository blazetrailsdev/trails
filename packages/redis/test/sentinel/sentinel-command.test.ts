import { Redis, type RedisOptions } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Sentinel } from "../helper.js";
import { RedisMock } from "../support/redis-mock.js";

const { LOCALHOST, MASTER_NAME, MASTER_PORT, SENTINEL_PORTS, SLAVE_PORT } = Sentinel;

type Entry = Record<string, string>;

describe.runIf(process.env.REDIS_URL)("SentinelCommandsTest", () => {
  const t = new Sentinel();
  const opened: Redis[] = [];
  const buildSentinelClient = (options: RedisOptions = {}) => {
    const redis = t.buildSentinelClient(options);
    opened.push(redis);
    return redis;
  };

  beforeEach((context) => t.setup(context));
  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
    await t.teardown();
  });

  it("sentinel command master", async () => {
    await t.waitForQuorum();

    const redis = buildSentinelClient();
    const result = (await redis.sentinel("master", MASTER_NAME)) as Entry;

    expect(result.name).toBe(MASTER_NAME);
    expect(result.ip).toBe(LOCALHOST);
  });

  it("sentinel command masters", async () => {
    await t.waitForQuorum();

    const redis = buildSentinelClient();
    const result = (await redis.sentinel("masters")) as Entry[];

    expect(result[0].name).toBe(MASTER_NAME);
    expect(result[0].ip).toBe(LOCALHOST);
    expect(result[0].port).toBe(MASTER_PORT);
  });

  it("sentinel command slaves", async () => {
    await t.waitForQuorum();

    const redis = buildSentinelClient();
    const result = (await redis.sentinel("slaves", MASTER_NAME)) as Entry[];

    expect(result[0].name).toBe(`${LOCALHOST}:${SLAVE_PORT}`);
    expect(result[0].ip).toBe(LOCALHOST);
    expect(result[0].port).toBe(SLAVE_PORT);
  });

  it("sentinel command sentinels", async () => {
    await t.waitForQuorum();

    const redis = buildSentinelClient();
    const result = (await redis.sentinel("sentinels", MASTER_NAME)) as Entry[];

    expect(result[0].ip).toBe(LOCALHOST);

    const actualPorts = result.map((r) => r.port).sort();
    const expectedPorts = SENTINEL_PORTS.slice(1);
    expect(actualPorts).toEqual(expectedPorts);
  });

  it("sentinel command get master by name", async () => {
    const redis = buildSentinelClient();
    const result = await redis.sentinel("get-master-addr-by-name", MASTER_NAME);

    expect(result).toEqual([LOCALHOST, MASTER_PORT]);
  });

  it("sentinel command list subcommand returns empty array when no entries", async () => {
    const commands = { sentinel: () => [] };
    await RedisMock.start(commands, {}, async (port) => {
      const redis = new Redis({ port });
      opened.push(redis);
      expect(await redis.sentinel("sentinels", MASTER_NAME)).toEqual([]);
    });
  });

  it("sentinel command ckquorum", async () => {
    await t.waitForQuorum();

    const redis = buildSentinelClient();
    const result = await redis.sentinel("ckquorum", MASTER_NAME);
    expect(result).toBe("OK 3 usable Sentinels. Quorum and failover authorization can be reached");
  });
});
