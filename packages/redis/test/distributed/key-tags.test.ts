import { Distributed } from "@blazetrails/redis";
import { afterEach, describe, expect, it } from "vitest";
import { Distributed as Helper, NODES, PORT } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributedKeyTags", () => {
  const opened: Distributed[] = [];
  const build = async (...args: Parameters<typeof Distributed.new>) => {
    const redis = await Distributed.new(...args);
    opened.push(redis);
    return redis;
  };

  afterEach(async () => {
    for (const redis of opened.splice(0)) await redis.close();
  });

  it("hashes consistently", async () => {
    const r1 = await build([`redis://127.0.0.1:${PORT}/15`, ...NODES]);
    const r2 = await build([`redis://127.0.0.1:${PORT}/15`, ...NODES]);
    const r3 = await build([`redis://127.0.0.1:${PORT}/15`, ...NODES]);

    expect(r2.nodeFor("foo").id).toBe(r1.nodeFor("foo").id);
    expect(r3.nodeFor("foo").id).toBe(r1.nodeFor("foo").id);
  });

  it("allows clustering of keys", async () => {
    const r = await build([...NODES]);
    await r.addNode(`redis://127.0.0.1:${PORT}/14`);
    await r.flushdb();

    for (let i = 0; i < 100; i++) {
      await r.set(`{foo}users:${i}`, i);
    }

    expect(await Promise.all(r.nodes.map(async (node) => (await node.keys()).length))).toEqual([
      0, 100,
    ]);
  });

  it("distributes keys if no clustering is used", async (context) => {
    const t = new Helper();
    await t.setup(context);
    const r = t.r;
    opened.push(r);
    await r.addNode(`redis://127.0.0.1:${PORT}/13`);
    await r.flushdb();

    await r.set("users:1", 1);
    await r.set("users:4", 4);

    expect(await Promise.all(r.nodes.map(async (node) => (await node.keys()).length))).toEqual([
      1, 1,
    ]);
  });

  it("allows passing a custom tag extractor", async () => {
    const r = await build([...NODES], { tag: /^(.+?):/ });
    await r.addNode(`redis://127.0.0.1:${PORT}/14`);
    await r.flushdb();

    for (let i = 0; i < 100; i++) {
      await r.set(`foo:users:${i}`, i);
    }

    expect(await Promise.all(r.nodes.map(async (node) => (await node.keys()).length))).toEqual([
      0, 100,
    ]);
  });
});
