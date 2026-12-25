import { block } from "@blazetrails/ruby-compat/hash";
import { CommandError, Client as RedisRbClient } from "@blazetrails/redis";
import { RedisClient } from "@blazetrails/redis-client";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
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

  it("error translate subclasses", () => {
    const error = class extends RedisClient.CommandError {};
    expect(RedisRbClient["translateErrorClass"](error)).toBe(CommandError);

    expect(() => RedisRbClient["translateErrorClass"](StandardError)).toThrow(KeyError);
  });

  it("error translate subclasses with a frozen mapping", () => {
    const mapping = Object.freeze(new Map(RedisRbClient.ERROR_MAPPING));
    const error = class extends RedisClient.CommandError {};
    expect(RedisRbClient["translateErrorClass"](error, { mapping })).toBe(CommandError);
    expect(mapping.has(error)).toBeFalsy();
  });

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
