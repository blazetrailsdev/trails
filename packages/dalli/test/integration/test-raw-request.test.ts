import { describe, expect, it } from "vitest";
import { JSONSerializer } from "../../lib/json-serializer.js";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import type { Client } from "../../lib/client.js";
import { bytes, memcachedPersistent, singleServerClient, twoServerClient } from "../helper.js";

describe("per-request raw option", () => {
  describe("using the meta protocol", () => {
    const payload = Marshal.dump({ secret: "value" }, -1, true);

    const storeSerialized = (client: Client, key: string) => client.set(key, { secret: "value" });

    it("returns raw bytes from get, get_cas, get_with_metadata and fetch", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await storeSerialized(dc, "rk");

        expect(await dc.get("rk", { raw: true })).toEqual(payload);
        expect((await dc.getCas("rk", { raw: true }))[0]).toEqual(payload);
        expect((await dc.getWithMetadata("rk", { raw: true })).value).toEqual(payload);
        expect(await dc.fetch("rk", null, { raw: true })).toEqual(payload);

        expect((await dc.getCas("rk"))[0]).toEqual({ secret: "value" });
        expect((await dc.getWithMetadata("rk")).value).toEqual({ secret: "value" });
      });
    });

    for (const [name, client, count] of [
      ["on a single server", singleServerClient, 2],
      ["across servers", twoServerClient, 20],
    ] as const) {
      it(`returns raw bytes from the multi-get methods ${name}`, async () => {
        const dc = client();
        await dc.flush();
        const keys = Array.from({ length: count }, (_, i) => `rk${i}`);
        for (const k of keys) await storeSerialized(dc, k);
        const raw = { reqOptions: { raw: true } };
        const payloads = keys.map(() => payload);

        expect(await dc.getMulti(keys, raw)).toEqual(new Map(keys.map((k) => [k, payload])));
        expect([...(await dc.getMultiCas(...keys, raw))!.values()].map(([v]) => v)).toEqual(
          payloads,
        );
        expect(
          [...(await dc.getMultiWithMetadata(...keys, raw))!.values()].map((h) => h.value),
        ).toEqual(payloads);

        expect((await dc.getMulti(keys))!.get("rk0")).toEqual({ secret: "value" });
      });
    }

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

      it("round-trips through set_multi and get_multi", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.setMulti({ rbig1: big, rbig2: big }, 0, { raw: true });
          const result = (await dc.getMulti("rbig1", "rbig2", { reqOptions: { raw: true } }))!;
          expect(Object.fromEntries([...result].map(([k, v]) => [k, bytes(v)]))).toEqual({
            rbig1: big,
            rbig2: big,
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
