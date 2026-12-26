import { Distributed, VERSION } from "@blazetrails/redis";
import { afterEach, describe, expect, it } from "vitest";
import { NODES, OPTIONS, PORT } from "../helper.js";

describe("TestDistributedInternals", () => {
  const opened: Distributed[] = [];
  const build = async (...args: Parameters<typeof Distributed.new>) => {
    const redis = await Distributed.new(...args);
    opened.push(redis);
    return redis;
  };

  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
  });

  it("provides a meaningful inspect", async () => {
    const nodes = [`redis://127.0.0.1:${PORT}/15`, ...NODES];
    const redis = await build(nodes);

    expect(redis.inspect()).toBe(
      `#<Redis client v${VERSION} for ${redis.nodes.map((node) => node.id).join(", ")}>`,
    );
  });

  it("default as urls", async () => {
    const nodes = [`redis://127.0.0.1:${PORT}/15`, ...NODES];
    const redis = await build(nodes);
    expect(redis.nodes.map((node) => node._client.serverUrl)).toEqual([
      `redis://127.0.0.1:${PORT}/15`,
      ...NODES,
    ]);
  });

  it("default as config hashes", async () => {
    const nodes = [
      { ...OPTIONS, host: "127.0.0.1" },
      { ...OPTIONS, host: "somehost", port: PORT + 1 },
    ];
    const redis = await build(nodes);
    expect(redis.nodes.map((node) => node._client.serverUrl)).toEqual([
      `redis://127.0.0.1:${PORT}/15`,
      `redis://somehost:${PORT + 1}/15`,
    ]);
  });

  it("as mix and match", async () => {
    const nodes = [
      "redis://127.0.0.1:7389/15",
      { ...OPTIONS, host: "somehost" },
      { ...OPTIONS, host: "somehost", port: PORT + 1 },
    ];
    const redis = await build(nodes);
    expect(redis.nodes.map((node) => node._client.serverUrl)).toEqual([
      "redis://127.0.0.1:7389/15",
      `redis://somehost:${PORT}/15`,
      `redis://somehost:${PORT + 1}/15`,
    ]);
  });

  it("override id", async () => {
    const nodes = [
      { ...OPTIONS, host: "127.0.0.1", id: "test" },
      { ...OPTIONS, host: "somehost", port: PORT + 1, id: "test1" },
    ];
    const redis = await build(nodes);
    expect(redis.nodes[0]._client.id).toBe("test");
    expect(redis.nodes.at(-1)!._client.id).toBe("test1");
    expect(redis.inspect()).toBe(
      `#<Redis client v${VERSION} for ${redis.nodes.map((node) => node.id).join(", ")}>`,
    );
  });

  it.runIf(process.env.REDIS_URL)("can be duped to create a new connection", async () => {
    const redis = await build([...NODES]);

    const clients = Number(
      ((await redis.info()) as Record<string, unknown>[])[0]["connected_clients"],
    );

    const r2 = await redis.dup();
    opened.push(r2);
    await r2.ping();

    expect(
      Number(((await redis.info()) as Record<string, unknown>[])[0]["connected_clients"]),
    ).toBe(clients + 1);
  });

  it.runIf(process.env.REDIS_URL)("keeps options after dup", async () => {
    const r1 = await build([...NODES], { tag: /^(\w+):/ });

    expect(() => r1.sinter("foo", "bar")).toThrow(Distributed.CannotDistribute);

    expect(await r1.sinter("baz:foo", "baz:bar")).toEqual([]);

    const r2 = await r1.dup();
    opened.push(r2);

    expect(() => r2.sinter("foo", "bar")).toThrow(Distributed.CannotDistribute);

    expect(await r2.sinter("baz:foo", "baz:bar")).toEqual([]);
  });
});
