import { CannotDistribute, Distributed as RedisDistributed } from "@blazetrails/redis";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Distributed, NODES, PORT } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestDistributed", () => {
  const t = new Distributed();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("handle multiple servers", async () => {
    const r = await RedisDistributed.new([`redis://127.0.0.1:${PORT}/15`, ...NODES]);
    try {
      for (let idx = 0; idx < 100; idx++) {
        await r.set(String(idx), `foo${idx}`);
      }

      for (let idx = 0; idx < 100; idx++) {
        expect(await r.get(String(idx))).toBe(`foo${idx}`);
      }

      expect((await r.keys("*")).sort()[0]).toBe("0");
      expect(await r.type("1")).toBe("string");
    } finally {
      await r.close();
    }
  });

  it("add nodes", async () => {
    const r = await RedisDistributed.new([...NODES], { timeout: 10 });
    try {
      expect(r.nodes[0]._client.host).toBe("127.0.0.1");
      expect(r.nodes[0]._client.port).toBe(PORT);
      expect(r.nodes[0]._client.db).toBe(15);
      expect(r.nodes[0]._client.timeout).toBe(10);

      await r.addNode("redis://127.0.0.1:6380/14");

      expect(r.nodes[1]._client.host).toBe("127.0.0.1");
      expect(r.nodes[1]._client.port).toBe(6380);
      expect(r.nodes[1]._client.db).toBe(14);
      expect(r.nodes[1]._client.timeout).toBe(10);
    } finally {
      await r.close();
    }
  });

  it("pipelining commands cannot be distributed", () => {
    expect(() =>
      r().pipelined(async () => {
        await r().lpush("foo", "s1");
        await r().lpush("foo", "s2");
      }),
    ).toThrow(CannotDistribute);
  });

  it("unknown commands does not work by default", () => {
    expect(() =>
      (r() as unknown as { notYetImplementedCommand(): unknown }).notYetImplementedCommand(),
    ).toThrow(/notYetImplementedCommand is not a function/);
  });
});
