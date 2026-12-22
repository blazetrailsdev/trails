import { describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { Compressor, GzipCompressor } from "../../lib/compressor.js";
import { UnmarshalError } from "../../lib/dalli.js";
import {
  MEMCACHE_SERVERS,
  isOpAddsetSucceeds,
  memcachedPersistent,
  singleServerClient,
} from "../helper.js";

const NoopCompressor = {
  compress: (data: Uint8Array) => data,
  decompress: (data: Uint8Array) => data,
};

describe("Compressor", () => {
  describe("using the meta protocol", () => {
    it("default to Dalli::Compressor", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.set(1, 2);

        expect(dc["_ring"]!.servers[0].compressor()).toBe(Compressor);
      });
    });

    it("refuses to decompress a value past decompressed_max_bytes", async () => {
      await memcachedPersistent({}, async (_dc) => {
        const attacker = singleServerClient({ stringFastpath: true });
        const cas = await attacker.set("bomb", new Uint8Array(16 * 1024 * 1024));
        expect(isOpAddsetSucceeds(cas)).toBe(true);

        const capped = singleServerClient({ decompressedMaxBytes: 1024 * 1024 });

        await expect(capped.get("bomb")).rejects.toThrow(UnmarshalError);
        expect(((await singleServerClient().get("bomb")) as Uint8Array).length).toBe(
          16 * 1024 * 1024,
        );
      });
    });

    it("support a custom compressor", async () => {
      await memcachedPersistent({}, async (_dc) => {
        const memcache = singleServerClient({ compressor: NoopCompressor });
        await memcache.set(1, 2);

        expect(memcache["_ring"]!.servers[0].compressor()).toBe(NoopCompressor);

        await memcachedPersistent({}, async (newdc) => {
          expect(await newdc.set("string-test", "a test string")).toBeTruthy();
          expect(await newdc.get("string-test")).toBe("a test string");
        });
      });
    });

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
