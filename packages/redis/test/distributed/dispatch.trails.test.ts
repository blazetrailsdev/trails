import {
  CannotDistribute,
  CommandError,
  Distributed,
  Redis,
  type RedisOptions,
} from "@blazetrails/redis";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NODES, PORT } from "../helper.js";
import { RedisMock } from "../support/redis-mock.js";

describe.runIf(process.env.REDIS_URL)("Distributed dispatch", () => {
  const opened: Distributed[] = [];
  const build = async () => {
    const redis = await Distributed.new([...NODES, `redis://127.0.0.1:${PORT}/14`]);
    opened.push(redis);
    return redis;
  };

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const redis of opened.splice(0)) await redis.close();
  });

  it("fans himport_prepare, himport_discard and himport_discard_all out to each node", async () => {
    const r = await build();
    const outcomes = [];
    for (const call of [
      () => r.himportPrepare("fs", ["f1"]),
      () => r.himportDiscard("fs"),
      () => r.himportDiscardAll(),
    ]) {
      outcomes.push(await call().catch((error: unknown) => error));
    }
    expect(
      outcomes.every(
        (outcome) =>
          outcome instanceof CommandError || (Array.isArray(outcome) && outcome.length === 2),
      ),
    ).toBe(true);
  });

  it("names FCALL_RO when it cannot distribute", async () => {
    const r = await build();
    const keys = r.nodes.map((node) =>
      Array.from({ length: 101 }, (_, i) => `fcall:${i}`).find((k) => r.nodeFor(k).id === node.id)!,
    );
    await expect(r.fcallRo("f", keys, [])).rejects.toThrow(
      new CannotDistribute("fcall_ro").message,
    );
  });

  it("replays registered fieldsets on a node before add_node puts it on the ring", async () => {
    const r = await build();
    const prepared: [number, string, unknown[]][] = [];
    vi.spyOn(Redis.prototype, "himportPrepare").mockImplementation(async function (
      this: Redis,
      name: string,
      ...fields: unknown[]
    ) {
      prepared.push([r.nodes.length, name, fields.flat(1)]);
      return "OK";
    });
    await r.himportPrepare("fs", ["f1", "f2"]);
    prepared.length = 0;

    await r.addNode(`redis://127.0.0.1:${PORT}/13`);

    expect(prepared).toEqual([[2, "fs", ["f1", "f2"]]]);
    expect(r.nodes.length).toBe(3);
  });

  it("runs a function on each master its sentinels resolve to", async () => {
    const loaded: string[] = [];
    const shard = (name: string, block: (node: RedisOptions) => unknown) => {
      const load = { role: () => ["master"], function: () => (loaded.push(name), "+OK") };
      return RedisMock.start(load, {}, (master) => {
        const sentinel = (command: string) =>
          command === "sentinels" ? [] : ["127.0.0.1", String(master)];
        const start = (port: number) => block({ name, sentinels: [{ host: "127.0.0.1", port }] });
        return RedisMock.start({ sentinel }, {}, start);
      });
    };
    await shard("a", (a) =>
      shard("b", async (b) => {
        const r = await Distributed.new([a, b]);
        opened.push(r);
        expect(await r.function("flush")).toEqual(["OK", "OK"]);
      }),
    );
    expect(loaded).toEqual(["a", "b"]);
  });
});
