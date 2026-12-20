import { block } from "@blazetrails/ruby-compat/hash";
import { CommandError } from "@blazetrails/redis";
import { bytes } from "@blazetrails/ruby-compat/string/bytes";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestClient", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("call", async () => {
    const result = await r().call("PING");
    expect(result).toBe("PONG");
  });

  it("call with arguments", async () => {
    const result = await r().call("SET", "foo", "bar");
    expect(result).toBe("OK");
  });

  it("with block", async () => {
    const result = await r().call(
      "INFO",
      block((l: string) => l.split(/\r?\n/).filter((line) => /uptime_in_days/.test(line))[0]),
    );
    expect(result).toBe("uptime_in_days:0");
  });

  it("call integers", async () => {
    const result = await r().call("INCR", "foo");
    expect(result).toBe(1);
  });

  it("call raise", async () => {
    await expect(r().call("INCR")).rejects.toThrow(CommandError);
  });

  // BLOCKED: port-redis-client-and-rebase-redis-on-it
  it.skip("error translate subclasses", () => {});

  // BLOCKED: port-redis-client-and-rebase-redis-on-it
  it.skip("error translate subclasses with a frozen mapping", () => {});

  it("mixed encoding", async () => {
    await r().call(
      "MSET",
      "fée",
      new Uint8Array([0x00, 0xff]),
      new Uint8Array([0x82, 0xb6, 0x88, 0xc4]),
      "\t",
    );
    expect(bytes((await r().call("GET", "fée")) as string)).toEqual([0x00, 0xff]);
    expect(await r().call("GET", new Uint8Array([0x82, 0xb6, 0x88, 0xc4]))).toBe("\t");

    await r().call("SET", new Uint8Array([0x00, 0xff]), "fée");
    expect(await r().call("GET", new Uint8Array([0x00, 0xff]))).toBe("fée");
  });
});
