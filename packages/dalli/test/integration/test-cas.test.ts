import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Base } from "../../lib/protocol/base.js";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import {
  isOpAddsetSucceeds,
  isOpCasSucceeds,
  isValidCas,
  memcachedPersistent,
  singleServerClient,
} from "../helper.js";

describe("CAS behavior", () => {
  describe("using the meta protocol", () => {
    describe("get_cas", () => {
      describe("when no block is given", () => {
        it("returns the value and a CAS", async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();

            await dc.set("key1", "abcd");
            const [value, cas] = (await dc.getCas("key1")) as [unknown, number];

            expect(value).toBe("abcd");
            expect(isValidCas(cas)).toBeTruthy();
          });
        });

        it('allows "Not found" as value', async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();

            await dc.set("key1", "Not found");
            const [value, cas] = (await dc.getCas("key1")) as [unknown, number];

            expect(value).toBe("Not found");
            expect(isValidCas(cas)).toBeTruthy();
          });
        });

        it("returns [nil, 0] on a miss", async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();
            const [value, cas] = (await dc.getCas("key1")) as [unknown, number];

            expect(value).toBeNull();
            expect(cas).toBe(0);
          });
        });
      });

      describe("when a block is given", () => {
        it("yields the value and a CAS to the block", async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();

            const expected = { blah: "blerg!" };

            const setCas = await dc.set("gets_key", expected);
            let getBlockCalled = false;
            const blockValue = SecureRandom.hex(4);
            let storedValue: unknown = null;
            let storedCas: unknown = null;

            const res = await dc.getCas("gets_key", null, (v, cas) => {
              getBlockCalled = true;
              storedValue = v;
              storedCas = cas;
              return blockValue;
            });

            expect(getBlockCalled).toBeTruthy();
            expect(storedValue).toEqual(expected);
            expect(isValidCas(storedCas)).toBeTruthy();
            expect(storedCas).toBe(setCas);
            expect(res).toBe(blockValue);
          });
        });

        it('allows "Not found" as value', async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();

            const expected = "Not found";

            const setCas = await dc.set("gets_key", expected);
            let getBlockCalled = false;
            const blockValue = SecureRandom.hex(4);
            let storedValue: unknown = null;
            let storedCas: unknown = null;

            const res = await dc.getCas("gets_key", null, (v, cas) => {
              getBlockCalled = true;
              storedValue = v;
              storedCas = cas;
              return blockValue;
            });

            expect(getBlockCalled).toBeTruthy();
            expect(storedValue).toBe(expected);
            expect(isValidCas(storedCas)).toBeTruthy();
            expect(storedCas).toBe(setCas);
            expect(res).toBe(blockValue);
          });
        });

        it("yields [nil, 0] to the block on a miss", async () => {
          await memcachedPersistent({}, async (dc) => {
            await dc.flush();

            let getBlockCalled = false;
            const blockValue = SecureRandom.hex(4);
            let storedValue: unknown = undefined;
            let storedCas: unknown = null;
            const res = await dc.getCas("gets_key", null, (v, cas) => {
              getBlockCalled = true;
              storedValue = v;
              storedCas = cas;
              return blockValue;
            });

            expect(getBlockCalled).toBeTruthy();
            expect(storedValue).toBeNull();
            expect(storedCas).toBe(0);
            expect(res).toBe(blockValue);
          });
        });
      });
    });

    it("supports multi-get with CAS", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.close();
        await dc.flush();

        const expectedHash: Record<string, unknown> = { a: "foo", b: 123 };
        for (const [k, v] of Object.entries(expectedHash)) await dc.set(k, v);

        const resp = await dc.getMultiCas(["a", "b", "c", "d", "e", "f"]);
        for (const [k, data] of resp!) {
          const value = data[0];
          const cas = data[1];

          expect(value).toBe(expectedHash[k]);
          expect(cas != null && cas !== 0).toBeTruthy();
        }

        await dc.getMultiCas(["a", "b", "c", "d", "e", "f"], (k, data) => {
          const value = data[0];
          const cas = data[1];

          expect(value).toBe(expectedHash[k]);
          expect(cas != null && cas !== 0).toBeTruthy();
        });
      });
    });

    it("supports replace-with-CAS operation", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        let cas: unknown = await dc.set("key", "value");

        cas = await dc.replaceCas("key", "value2", cas);

        expect(cas).toBeTypeOf("number");

        expect(await dc.get("key")).toBe("value2");
      });
    });

    it("supports delete with CAS", async () => {
      await memcachedPersistent({}, async (dc) => {
        const cas = (await dc.set("some_key", "some_value")) as number;

        expect(await dc.deleteCas("some_key", cas + 1)).toBeFalsy();
        expect(await dc.get("some_key")).toBe("some_value");

        await dc.deleteCas("some_key", cas);

        expect(await dc.get("some_key")).toBeNull();

        expect(await dc.deleteCas("nonexist", 123)).toBeFalsy();
      });
    });

    it("handles CAS round-trip operations", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        let expected: unknown = { blah: "blerg!" };
        await dc.set("some_key", expected);

        const [value, firstCas] = (await dc.getCas("some_key")) as [unknown, number];
        let cas = firstCas;

        expect(expected).toEqual(value);
        expect(cas != null && cas !== 0).toBeTruthy();

        expected = { blah: "set succeeded" };

        expect(await dc.setCas("some_key", expected, cas + 1)).toBeFalsy();
        expect(
          isOpAddsetSucceeds((cas = (await dc.setCas("some_key", expected, cas)) as number)),
        ).toBeTruthy();

        expected = { blah: "replace succeeded" };

        expect(await dc.replaceCas("some_key", expected, cas + 1)).toBeFalsy();
        expect(
          isOpAddsetSucceeds((cas = (await dc.replaceCas("some_key", expected, cas)) as number)),
        ).toBeTruthy();

        expect(await dc.deleteCas("some_key", cas + 1)).toBeFalsy();
        expect(await dc.deleteCas("some_key", cas)).toBeTruthy();
      });
    });

    describe("with a CAS that is not an unsigned 64-bit integer", () => {
      const badCasValues = ["abc", "123x", -1, 2n ** 64n];

      it("raises from set_cas, replace_cas and delete_cas and leaves the item unchanged", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("cas_key", "original");
        const connMgr = (dc as unknown as { ring(): { servers: Base[] } }).ring().servers[0];

        for (const bad of badCasValues) {
          await expect(dc.setCas("cas_key", "changed", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.replaceCas("cas_key", "changed", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.deleteCas("cas_key", bad)).rejects.toThrow(ArgumentError);
        }

        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("cas_key")).toBe("original");
      });

      it("raises inside a quiet block without discarding earlier quiet writes", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("cas_key", "original");

        await dc.quiet(async () => {
          await dc.set("earlier", "kept");
          await expect(dc.setCas("cas_key", "changed", "abc")).rejects.toThrow(ArgumentError);
        });

        expect(await dc.get("earlier")).toBe("kept");
        expect(await dc.get("cas_key")).toBe("original");
      });
    });

    it("accepts a CAS given as a String of decimal digits", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        const cas = (await dc.set("cas_key", "original")) as number;

        expect(await dc.setCas("cas_key", "changed", String(cas + 1))).toBeFalsy();
        expect(isOpAddsetSucceeds(await dc.setCas("cas_key", "changed", String(cas)))).toBeTruthy();
        expect(await dc.get("cas_key")).toBe("changed");
      });
    });

    describe("flush", () => {
      const badDelays = ["abc", "10x", -1, 1.5];

      it("raises on a delay that is not a non-negative integer and flushes nothing", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("survivor", "value");
        const connMgr = (dc as unknown as { ring(): { servers: Base[] } }).ring().servers[0];

        for (const bad of badDelays) {
          await expect(dc.flush(bad)).rejects.toThrow(ArgumentError);
        }

        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });
    });

    describe("cas", () => {
      it("does not call the block when the key has no existing value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const resp = await dc.cas("cas_key", () => {
            throw new Error("Value it not exist");
          });

          expect(resp).toBeNull();
          expect(await dc.cas("cas_key")).toBeNull();
        });
      });

      it("calls the block and sets a new value when the key has an existing value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const expected = { blah: "blerg!" };
          await dc.set("cas_key", expected);

          const mutated = { blah: "foo!" };
          const resp = await dc.cas("cas_key", (value: unknown) => {
            expect(value).toEqual(expected);
            return mutated;
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();

          expect(await dc.get("cas_key")).toEqual(mutated);
        });
      });

      it("calls the block and sets a new value when the key has the value 'Not found'", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const expected = "Not found";
          await dc.set("cas_key", expected);

          const mutated = { blah: "foo!" };
          const resp = await dc.cas("cas_key", (value: unknown) => {
            expect(value).toBe(expected);
            return mutated;
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();

          expect(await dc.get("cas_key")).toEqual(mutated);
        });
      });

      it("does not call the block when the key holds a stored nil and cache_nils is false", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("cas_key", null);

          const resp = await dc.cas("cas_key", () => {
            throw new Error("block should not be called");
          });

          expect(resp).toBeNull();
        });
      });

      it("calls the block when the key holds a stored nil and cache_nils is true", async () => {
        await memcachedPersistent({ cacheNils: true }, async (dc) => {
          await dc.flush();
          await dc.set("cas_key", null);

          let called = false;
          const resp = await dc.cas("cas_key", (value: unknown) => {
            called = true;

            expect(value).toBeNull();
            return "mutated";
          });

          expect(called).toBeTruthy();
          expect(isOpCasSucceeds(resp)).toBeTruthy();
          expect(await dc.get("cas_key")).toBe("mutated");
        });
      });

      it("does not call the block on a miss when cache_nils is true", async () => {
        await memcachedPersistent({ cacheNils: true }, async (dc) => {
          await dc.flush();

          const resp = await dc.cas("cas_key", () => {
            throw new Error("block should not be called");
          });

          expect(resp).toBeNull();
          expect(await dc.get("cas_key")).toBeNull();
        });
      });
    });

    describe("cas!", () => {
      it("calls the block and sets a new value  when the key has no existing value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const mutated = { blah: "foo!" };
          const resp = await dc.casBang("cas_key", (value: unknown) => {
            expect(value).toBeNull();
            return mutated;
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();

          expect(await dc.get("cas_key")).toEqual(mutated);
        });
      });

      it("calls the block and sets a new value when the key has an existing value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const expected = { blah: "blerg!" };
          await dc.set("cas_key", expected);

          const mutated = { blah: "foo!" };
          const resp = await dc.casBang("cas_key", (value: unknown) => {
            expect(value).toEqual(expected);
            return mutated;
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();

          expect(await dc.get("cas_key")).toEqual(mutated);
        });
      });

      it("calls the block and sets a new value when the key has the value 'Not found'", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const expected = "Not found";
          await dc.set("cas_key", expected);

          const mutated = { blah: "foo!" };
          const resp = await dc.casBang("cas_key", (value: unknown) => {
            expect(value).toBe(expected);
            return mutated;
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();

          expect(await dc.get("cas_key")).toEqual(mutated);
        });
      });

      it("does not overwrite a value created by another writer when the key has no existing value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const resp = await dc.casBang("cas_key", async (value: unknown) => {
            expect(value).toBeNull();
            await dc.set("cas_key", "other writer");
            return "mine";
          });

          expect(resp).toBeFalsy();
          expect(await dc.get("cas_key")).toBe("other writer");
        });
      });

      it("calls the block with nil when the key holds a stored nil and cache_nils is true", async () => {
        await memcachedPersistent({ cacheNils: true }, async (dc) => {
          await dc.flush();
          await dc.set("cas_key", null);

          const resp = await dc.casBang("cas_key", (value: unknown) => {
            expect(value).toBeNull();
            return "mutated";
          });

          expect(isOpCasSucceeds(resp)).toBeTruthy();
          expect(await dc.get("cas_key")).toBe("mutated");
        });
      });
    });
  });
});
