import { XXH3, type Redis } from "@blazetrails/redis";
import { pack } from "@blazetrails/ruby-compat/array";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../helper.js";

const VALUES = Object.freeze([
  "",
  "a",
  "bar",
  "hello",
  "12345",
  "The quick brown fox jumps over the lazy dog",
  pack([...Array(256).keys()], "C*"),
  "x".repeat(10_000),
]);

describe.runIf(process.env.REDIS_URL)("TestDigestConsistency", () => {
  const t = new Client();
  let r: Redis;

  beforeEach(async (context) => {
    await t.setup(context);
    r = t.r;
  });

  afterEach(() => t.teardown());

  it("local and server digests agree", () =>
    t.targetVersion("8.4.0", async () => {
      for (const value of VALUES) {
        await r.set("digest-consistency", value);
        expect(
          await r.digest("digest-consistency"),
          `digest mismatch for ${rbInspect(value)}`,
        ).toBe(XXH3.hexdigest(value));
      }
    }));

  it("set ifdeq with a locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const localDigest = XXH3.hexdigest("bar");

      expect(await r.set("foo", "baz", { ifdeq: localDigest })).toBeTruthy();
      expect(await r.get("foo")).toBe("baz");
    }));

  it("set ifdeq with a stale locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const staleDigest = XXH3.hexdigest("some other value");

      expect(!(await r.set("foo", "baz", { ifdeq: staleDigest }))).toBeTruthy();
      expect(await r.get("foo")).toBe("bar");
    }));

  it("set ifdne with a locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const otherDigest = XXH3.hexdigest("some other value");

      expect(await r.set("foo", "baz", { ifdne: otherDigest })).toBeTruthy();
      expect(await r.get("foo")).toBe("baz");
    }));

  it("set ifdne with the current locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const currentDigest = XXH3.hexdigest("bar");

      expect(!(await r.set("foo", "baz", { ifdne: currentDigest }))).toBeTruthy();
      expect(await r.get("foo")).toBe("bar");
    }));

  it("delex ifdeq with a locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const localDigest = XXH3.hexdigest("bar");

      expect(await r.delex("foo", { ifdeq: localDigest })).toBe(1);
      expect(await r.get("foo")).toBeNull();
    }));

  it("delex ifdeq with a stale locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      await r.set("foo", "bar");
      const staleDigest = XXH3.hexdigest("some other value");

      expect(await r.delex("foo", { ifdeq: staleDigest })).toBe(0);
      expect(await r.get("foo")).toBe("bar");
    }));

  it("lock extend and release with a locally computed digest", () =>
    t.targetVersion("8.4.0", async () => {
      const ownerToken = "owner:abc123";

      expect(await r.set("lock:resource", ownerToken, { nx: true, ex: 30 })).toBeTruthy();

      const currentDigest = XXH3.hexdigest(ownerToken);
      expect(
        await r.set("lock:resource", ownerToken, { ex: 60, ifdeq: currentDigest }),
      ).toBeTruthy();

      const staleDigest = XXH3.hexdigest("owner:someone-else");
      expect(!(await r.set("lock:resource", "stolen", { ifdeq: staleDigest }))).toBeTruthy();
      expect(await r.delex("lock:resource", { ifdeq: staleDigest })).toBe(0);
      expect(await r.get("lock:resource")).toBe(ownerToken);

      expect(await r.delex("lock:resource", { ifdeq: currentDigest })).toBe(1);
      expect(await r.get("lock:resource")).toBeNull();
    }));
});
