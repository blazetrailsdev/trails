import { describe, expect, it } from "vitest";
import { JSONSerializer } from "../../lib/json-serializer.js";
import { bytes, memcachedPersistent } from "../helper.js";

describe("per-request raw option", () => {
  describe("using the meta protocol", () => {
    describe("with values above the compression threshold", () => {
      const big = "x".repeat(5000);

      it("round-trips through set and get", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("rbig", big, 0, { raw: true });

          expect(bytes(await dc.get("rbig", { raw: true }))).toBe(big);
        });
      });

      it("round-trips through set and get_multi", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("rbig", big, 0, { raw: true });

          const result = (await dc.getMulti("rbig", { reqOptions: { raw: true } }))!;

          expect(Object.fromEntries([...result].map(([k, v]) => [k, bytes(v)]))).toEqual({
            rbig: big,
          });
        });
      });
    });
  });
});

describe("Dalli::JSONSerializer", () => {
  describe("using the meta protocol", () => {
    it("round-trips JSON values", async () => {
      await memcachedPersistent({ serializer: JSONSerializer }, async (dc) => {
        const value = { a: [1, 2.5, true, null], b: "str" };
        await dc.set("jk", value);

        expect(await dc.get("jk")).toEqual(value);
      });
    });

    it("never creates objects from a stored json_class", async () => {
      await memcachedPersistent({ serializer: JSONSerializer }, async (dc) => {
        const stored = { json_class: "Range", a: [1, 2, false] };
        await dc.set("jk", stored);

        expect(await dc.get("jk")).toEqual(stored);
      });
    });
  });
});
