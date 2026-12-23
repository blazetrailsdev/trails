import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { bytes, memcachedPersistent } from "../helper.js";

describe("numeric flag injection", () => {
  describe("using the meta protocol", () => {
    it("rejects an incr/decr default that would inject commands", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("victim", "role=guest", 0, { raw: true });

        const overwrite = "1\r\nset victim 0 0 10\r\nrole=ADMIN\r\n";
        const flush = "1\r\nflush_all\r\n";
        await expect(dc.incr("counter", 1, 0, overwrite)).rejects.toThrow(ArgumentError);
        await expect(dc.incr("counter", 1, 0, flush)).rejects.toThrow(ArgumentError);
        await expect(dc.decr("counter", 1, 0, overwrite)).rejects.toThrow(ArgumentError);
        await expect(dc.decr("counter", 1, 0, flush)).rejects.toThrow(ArgumentError);

        expect(bytes(await dc.get("victim", { raw: true }))).toBe("role=guest");
        expect(await dc.get("counter")).toBeNull();
      });
    });

    it("rejects fetch_with_lock TTLs that would inject commands", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("victim", "alive");

        const lockTtl = "30\r\nflush_all\r\n";
        await expect(dc.fetchWithLock("k", { ttl: 60, lockTtl }, () => "v")).rejects.toThrow(
          ArgumentError,
        );
        const recacheThreshold = "5\r\nflush_all\r\n";
        await expect(
          dc.fetchWithLock("k", { ttl: 60, recacheThreshold }, () => "v"),
        ).rejects.toThrow(ArgumentError);

        expect(await dc.get("victim")).toBe("alive");
      });
    });

    it("still accepts Integer and decimal String defaults", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        expect(await dc.incr("counter_int", 1, 0, 5)).toBe(5);
        expect(await dc.incr("counter_str", 1, 0, "010")).toBe(10);
        expect(await dc.incr("counter_str", 1)).toBe(11);
      });
    });

    it("keeps the connection usable after rejecting a value", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await expect(dc.incr("counter", 1, 0, "1\r\nflush_all\r\n")).rejects.toThrow(ArgumentError);

        await dc.set("after", "ok");

        expect(await dc.get("after")).toBe("ok");
      });
    });
  });
});
