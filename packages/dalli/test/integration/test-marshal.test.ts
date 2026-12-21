import { describe, expect, it } from "vitest";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { MarshalError, ValueOverMaxSize } from "../../lib/dalli.js";
import { ValueMarshaller } from "../../lib/protocol/value-marshaller.js";
import { bytes, memcachedPersistent } from "../helper.js";

describe("Serializer configuration", () => {
  describe("using the meta protocol", () => {
    it("does not allow values over the 1MB limit", async () => {
      await memcachedPersistent({}, async (dc) => {
        const value = SecureRandom.randomBytes(1024 * 1024 + 30_000);

        await expect(dc.set("verylarge", value)).rejects.toThrow(ValueOverMaxSize);
      });
    });

    it("raises ValueOverMaxSize for a value that fits only without the key and item header", async () => {
      await memcachedPersistent({}, async (dc) => {
        const value = "x".repeat(1024 * 1024);

        await expect(
          dc.set("verylarge", value, null, { raw: true, compress: false }),
        ).rejects.toThrow(ValueOverMaxSize);
      });
    });

    it(
      "stores the largest value that the item size limit allows",
      { timeout: 30_000 },
      async () => {
        await memcachedPersistent({}, async (dc) => {
          const key = "verylarge";
          const overhead = ValueMarshaller.ITEM_OVERHEAD_BYTES;
          const value = "x".repeat(1024 * 1024 - key.length - overhead);

          expect(await dc.set(key, value, null, { raw: true, compress: false })).toBeTruthy();
          expect(bytes(await dc.get(key, { raw: true }))).toBe(value);
        });
      },
    );

    it("allow large values under the limit to be set", async () => {
      await memcachedPersistent({}, async (dc) => {
        const value = "0".repeat(1024 * 1024);

        expect(await dc.set("verylarge", value, null, { compress: true })).toBeTruthy();
      });
    });

    it("errors appropriately when the value cannot be marshalled", async () => {
      await memcachedPersistent({}, async (dc) => {
        await expect(dc.set("a", () => true)).rejects.toThrow(MarshalError);
      });
    });
  });
});
