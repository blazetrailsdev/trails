import { describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { GzipCompressor } from "../../lib/compressor.js";
import { MEMCACHE_SERVERS, isOpAddsetSucceeds, memcachedPersistent } from "../helper.js";

describe("Compressor", () => {
  describe("using the meta protocol", () => {
    describe("GzipCompressor", () => {
      it("compress and uncompress data using Zlib::GzipWriter/Reader", async () => {
        await memcachedPersistent({}, async (_dc) => {
          const memcache = new Client(MEMCACHE_SERVERS, {
            compress: true,
            compressor: GzipCompressor,
          });
          const data = Array.from({ length: 1025 }, () =>
            String.fromCharCode(65 + Math.floor(Math.random() * 26)),
          ).join("");

          expect(isOpAddsetSucceeds(await memcache.set("test", data))).toBeTruthy();
          expect(await memcache.get("test")).toBe(data);
          expect(memcache["ring"]().servers[0].compressor()).toBe(GzipCompressor);
          await memcache.close();
        });
      });
    });
  });
});
