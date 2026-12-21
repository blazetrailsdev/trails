import type { Redis } from "@blazetrails/redis";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

describe.runIf(process.env.REDIS_URL)("TestBitpos", () => {
  const t = new Client();
  let r: Redis;

  beforeEach(async (context) => {
    await t.setup(context);
    r = t.r;
  });

  afterEach(() => t.teardown());

  it("bitpos empty zero", async () => {
    await r.del("foo");
    expect(await r.bitpos("foo", 0)).toBe(0);
  });

  it("bitpos empty one", async () => {
    await r.del("foo");
    expect(await r.bitpos("foo", 1)).toBe(-1);
  });

  it("bitpos zero", async () => {
    await r.set("foo", new Uint8Array([0xff, 0xf0, 0x00]));
    expect(await r.bitpos("foo", 0)).toBe(12);
  });

  it("bitpos one", async () => {
    await r.set("foo", new Uint8Array([0x00, 0x0f, 0x00]));
    expect(await r.bitpos("foo", 1)).toBe(12);
  });

  it("bitpos zero end is given", async () => {
    await r.set("foo", new Uint8Array([0xff, 0xff, 0xff]));
    expect(await r.bitpos("foo", 0)).toBe(24);
    expect(await r.bitpos("foo", 0, 0)).toBe(24);
    expect(await r.bitpos("foo", 0, 0, -1)).toBe(-1);
  });

  it("bitpos one intervals", async () => {
    await r.set("foo", new Uint8Array([0x00, 0xff, 0x00]));
    expect(await r.bitpos("foo", 1, 0, -1)).toBe(8);
    expect(await r.bitpos("foo", 1, 1, -1)).toBe(8);
    expect(await r.bitpos("foo", 1, 2, -1)).toBe(-1);
    expect(await r.bitpos("foo", 1, 2, 200)).toBe(-1);
    expect(await r.bitpos("foo", 1, 1, 1)).toBe(8);
  });

  it("bitpos one intervals bit range", async () => {
    await r.set("foo", new Uint8Array([0x00, 0xff, 0x00]));
    expect(await r.bitpos("foo", 1, 8, -1, { scale: "bit" })).toBe(8);
    expect(await r.bitpos("foo", 1, 8, -1, { scale: "byte" })).toBe(-1);
  });

  it("bitpos raise exception if stop not start", () => {
    expect(() => r.bitpos("foo", 0, null, 2)).toThrow(ArgumentError);
  });
});
