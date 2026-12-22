import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { uniq } from "@blazetrails/ruby-compat/array";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

type Pair = [string, number];

describe.runIf(process.env.REDIS_URL)("TestScanning", () => {
  const t = new Client();
  const r = () => t.r;

  beforeEach((context) => t.setup(context));
  afterEach(() => t.teardown());

  it("scan basic", async () => {
    await r().debug("populate", 1000);
    let cursor: unknown = 0;
    const allKeys: string[] = [];
    for (;;) {
      let keys: string[];
      [cursor, keys] = await r().scan(cursor);
      allKeys.push(...keys);
      if (cursor === "0") break;
    }
    expect(new Set(allKeys).size).toBe(1000);
  });

  it("scan count", async () => {
    await r().debug("populate", 1000);
    let cursor: unknown = 0;
    const allKeys: string[] = [];
    for (;;) {
      let keys: string[];
      [cursor, keys] = await r().scan(cursor, { count: 5 });
      allKeys.push(...keys);
      if (cursor === "0") break;
    }
    expect(new Set(allKeys).size).toBe(1000);
  });

  it("scan match", async () => {
    await r().debug("populate", 1000);
    let cursor: unknown = 0;
    const allKeys: string[] = [];
    for (;;) {
      let keys: string[];
      [cursor, keys] = await r().scan(cursor, { match: "key:1??" });
      allKeys.push(...keys);
      if (cursor === "0") break;
    }
    expect(new Set(allKeys).size).toBe(100);
  });

  it("scan type", () =>
    t.targetVersion("6.0.0", async () => {
      await r().debug("populate", 1000);
      await r().zadd("foo", [1, "s1", 2, "s2", 3, "s3"]);
      await r().zadd("bar", [6, "s1", 5, "s2", 4, "s3"]);
      await r().hset("baz", "k1", "v1");
      let cursor: unknown = 0;
      const allKeys: string[] = [];
      for (;;) {
        let keys: string[];
        [cursor, keys] = await r().scan(cursor, { type: "zset" });
        allKeys.push(...keys);
        if (cursor === "0") break;
      }
      expect(new Set(allKeys).size).toBe(2);
    }));

  it("scan each enumerator", async () => {
    await r().debug("populate", 1000);
    const scanEnumerator = r().scanEach();
    expect(scanEnumerator instanceof Enumerator).toBe(true);

    const keysFromScan = [...new Set(await (scanEnumerator as Enumerator).toA())];
    const allKeys = await r().keys("*");
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("scan each enumerator match", async () => {
    await r().debug("populate", 1000);
    const keysFromScan = [
      ...new Set(await (r().scanEach({ match: "key:1??" }) as Enumerator).toA()),
    ];
    const allKeys = await r().keys("key:1??");
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("scan each enumerator type", () =>
    t.targetVersion("6.0.0", async () => {
      await r().debug("populate", 1000);
      await r().zadd("key:zset", [1, "s1", 2, "s2", 3, "s3"]);
      await r().hset("key:hash:1", "k1", "v1");
      await r().hset("key:hash:2", "k2", "v2");
      const keysFromScan = [...new Set(await (r().scanEach({ type: "hash" }) as Enumerator).toA())];
      const allKeys = await r().keys("key:hash:*");
      expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
    }));

  it("scan each block", async () => {
    await r().debug("populate", 100);
    const keysFromScan: unknown[] = [];
    await r().scanEach({}, (key) => keysFromScan.push(key));
    const allKeys = await r().keys("*");
    expect(rbEqual(allKeys.sort(), [...new Set(keysFromScan)].sort())).toBeTruthy();
  });

  it("scan each block match", async () => {
    await r().debug("populate", 100);
    const keysFromScan: unknown[] = [];
    await r().scanEach({ match: "key:1?" }, (key) => keysFromScan.push(key));
    const allKeys = await r().keys("key:1?");
    expect(rbEqual(allKeys.sort(), [...new Set(keysFromScan)].sort())).toBeTruthy();
  });

  it("sscan each enumerator", async () => {
    const elements: unknown[] = [];
    for (let j = 0; j < 100; j++) elements.push(`ele:${j}`);
    await r().sadd("set", elements);
    const scanEnumerator = r().sscanEach("set");
    expect(scanEnumerator instanceof Enumerator).toBe(true);

    const keysFromScan = [...new Set(await (scanEnumerator as Enumerator).toA())];
    const allKeys = await r().smembers("set");
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("sscan each enumerator match", async () => {
    const elements: unknown[] = [];
    for (let j = 0; j < 100; j++) elements.push(`ele:${j}`);
    await r().sadd("set", elements);
    const keysFromScan = [
      ...new Set(await (r().sscanEach("set", { match: "ele:1?" }) as Enumerator).toA()),
    ];
    const allKeys = (await r().smembers("set")).filter((k) => /^ele:1.$/.test(k));
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("sscan each enumerator block", async () => {
    const elements: unknown[] = [];
    for (let j = 0; j < 100; j++) elements.push(`ele:${j}`);
    await r().sadd("set", elements);
    const keysFromScan: unknown[] = [];
    await r().sscanEach("set", {}, (key) => keysFromScan.push(key));
    const allKeys = await r().smembers("set");
    expect(rbEqual(allKeys.sort(), [...new Set(keysFromScan)].sort())).toBeTruthy();
  });

  it("sscan each enumerator block match", async () => {
    const elements: unknown[] = [];
    for (let j = 0; j < 100; j++) elements.push(`ele:${j}`);
    await r().sadd("set", elements);
    const keysFromScan: unknown[] = [];
    await r().sscanEach("set", { match: "ele:1?" }, (key) => keysFromScan.push(key));
    const allKeys = (await r().smembers("set")).filter((k) => /^ele:1.$/.test(k));
    expect(rbEqual(allKeys.sort(), [...new Set(keysFromScan)].sort())).toBeTruthy();
  });

  it("hscan with encoding", async () => {
    for (const enc of ["ziplist", "hashtable"]) {
      await r().del("set");

      let count = 1000;
      if (enc === "ziplist") count = 30;
      const elements: unknown[] = [];
      for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
      await r().hmset("hash", ...elements);
      let cursor: unknown = 0;
      const allKeyValues: unknown[] = [];
      for (;;) {
        let keyValues: unknown[];
        [cursor, keyValues] = await r().hscan("hash", cursor);
        allKeyValues.push(...keyValues);
        if (cursor === "0") break;
      }

      const keys2: string[] = [];
      for (const [k, v] of allKeyValues as [string, string][]) {
        expect(k).toBe(`key:${v}`);
        keys2.push(k);
      }
      expect(new Set(keys2).size).toBe(count);
    }
  });

  it("hscan novalues", () =>
    t.targetVersion("7.4.0", async () => {
      const count = 1000;
      const elements: unknown[] = [];
      for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
      await r().hmset("hash", ...elements);
      let cursor: unknown = 0;
      const allKeys: unknown[] = [];
      for (;;) {
        let keys: unknown[];
        [cursor, keys] = await r().hscan("hash", cursor, { novalues: true });
        allKeys.push(...keys);
        if (cursor === "0") break;
      }
      expect(new Set(allKeys).size).toBe(count);
      expect(allKeys.every((k) => (k as string).startsWith("key:"))).toBe(true);
    }));

  it("hscan each enumerator", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
    await r().hmset("hash", ...elements);
    const scanEnumerator = r().hscanEach("hash");
    expect(scanEnumerator instanceof Enumerator).toBe(true);

    const keysFromScan = uniq(await (scanEnumerator as Enumerator).toA());
    const allKeys = Object.entries(await r().hgetall("hash"));
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("hscan each enumerator match", async () => {
    const count = 100;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
    await r().hmset("hash", ...elements);
    const keysFromScan = uniq(
      await (r().hscanEach("hash", { match: "key:1?" }) as Enumerator).toA(),
    );
    const allKeys = Object.entries(await r().hgetall("hash")).filter(([k]) => /^key:1.$/.test(k));
    expect(rbEqual(allKeys.sort(), keysFromScan.sort())).toBeTruthy();
  });

  it("hscan each block", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
    await r().hmset("hash", ...elements);
    const keysFromScan: unknown[] = [];
    await r().hscanEach("hash", {}, (pair) => keysFromScan.push(pair));
    const allKeys = Object.entries(await r().hgetall("hash"));
    expect(rbEqual(allKeys.sort(), uniq(keysFromScan).sort())).toBeTruthy();
  });

  it("hscan each block match", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
    await r().hmset("hash", ...elements);
    const keysFromScan: unknown[] = [];
    await r().hscanEach("hash", { match: "key:1?" }, (pair) => keysFromScan.push(pair));
    const allKeys = Object.entries(await r().hgetall("hash")).filter(([k]) => /^key:1.$/.test(k));
    expect(rbEqual(allKeys.sort(), uniq(keysFromScan).sort())).toBeTruthy();
  });

  it("hscan each block novalues", () =>
    t.targetVersion("7.4.0", async () => {
      const count = 1000;
      const elements: unknown[] = [];
      for (let j = 0; j < count; j++) elements.push(`key:${j}`, String(j));
      await r().hmset("hash", ...elements);
      const keys: unknown[] = [];
      const values: unknown[] = [];
      await r().hscanEach("hash", { novalues: true }, (pair) => {
        const [field, value] = [pair].flat();
        keys.push(field);
        values.push(value);
      });
      expect(new Set(keys).size).toBe(count);
      expect(values.every((value) => value == null)).toBe(true);
    }));

  it("zscan with encoding", async () => {
    for (const enc of ["ziplist", "skiplist"]) {
      await r().del("zset");

      let count = 1000;
      if (enc === "ziplist") count = 30;
      const elements: unknown[] = [];
      for (let j = 0; j < count; j++) elements.push(j, `key:${j}`);
      await r().zadd("zset", elements);
      let cursor: unknown = 0;
      const allKeyScores: unknown[] = [];
      for (;;) {
        let keyScores: unknown[];
        [cursor, keyScores] = await r().zscan("zset", cursor);
        allKeyScores.push(...keyScores);
        if (cursor === "0") break;
      }

      const keys2: string[] = [];
      for (const [k, v] of allKeyScores as Pair[]) {
        expect(typeof v === "number").toBe(true);
        expect(k).toBe(`key:${Math.trunc(v)}`);
        keys2.push(k);
      }
      expect(new Set(keys2).size).toBe(count);
    }
  });

  it("zscan each enumerator", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(j, `key:${j}`);
    await r().zadd("zset", elements);
    const scanEnumerator = r().zscanEach("zset");
    expect(scanEnumerator instanceof Enumerator).toBe(true);

    const scoresFromScan = uniq(await (scanEnumerator as Enumerator).toA());
    const memberScores = (await r().zrange("zset", 0, -1, { withScores: true })) as Pair[];
    expect(rbEqual(memberScores.sort(), scoresFromScan.sort())).toBeTruthy();
  });

  it("zscan each enumerator match", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(j, `key:${j}`);
    await r().zadd("zset", elements);
    const scoresFromScan = uniq(
      await (r().zscanEach("zset", { match: "key:1??" }) as Enumerator).toA(),
    );
    const memberScores = (await r().zrange("zset", 0, -1, { withScores: true })) as Pair[];
    const filteredMembers = memberScores.filter(([k]) => /^key:1..$/.test(k));
    expect(rbEqual(filteredMembers.sort(), scoresFromScan.sort())).toBeTruthy();
  });

  it("zscan each block", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(j, `key:${j}`);
    await r().zadd("zset", elements);
    const scoresFromScan: unknown[] = [];
    await r().zscanEach("zset", {}, (pair) => scoresFromScan.push(pair));
    const memberScores = (await r().zrange("zset", 0, -1, { withScores: true })) as Pair[];
    expect(rbEqual(memberScores.sort(), uniq(scoresFromScan).sort())).toBeTruthy();
  });

  it("zscan each block match", async () => {
    const count = 1000;
    const elements: unknown[] = [];
    for (let j = 0; j < count; j++) elements.push(j, `key:${j}`);
    await r().zadd("zset", elements);
    const scoresFromScan: unknown[] = [];
    await r().zscanEach("zset", { match: "key:1??" }, (pair) => scoresFromScan.push(pair));
    const memberScores = (await r().zrange("zset", 0, -1, { withScores: true })) as Pair[];
    const filteredMembers = memberScores.filter(([k]) => /^key:1..$/.test(k));
    expect(rbEqual(filteredMembers.sort(), uniq(scoresFromScan).sort())).toBeTruthy();
  });
});
