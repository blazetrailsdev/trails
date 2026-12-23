import { describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { RetryableNetworkError } from "../../lib/dalli.js";
import type { Base } from "../../lib/protocol/base.js";
import { MEMCACHE_SERVERS, bytes, memcachedPersistent } from "../helper.js";

describe("Retrying a request with a namespace", () => {
  describe("using the meta protocol", () => {
    async function withOneTransientFailure(
      client: Client,
      block: (seen: [string, unknown][]) => Promise<void>,
    ): Promise<void> {
      const server = (client as unknown as { ring(): { servers: Base[] } }).ring().servers[0];
      const original = server.request;
      const seen: [string, unknown][] = [];
      let failed = false;
      server.request = async function (this: Base, opkey: string, ...args: unknown[]) {
        seen.push([opkey, args[0]]);
        if (!failed) {
          failed = true;
          throw new RetryableNetworkError("transient blip");
        }

        return await original.call(this, opkey, ...args);
      };
      try {
        await block(seen);
      } finally {
        server.request = original;
      }
    }

    const namespacedClient = () => new Client(MEMCACHE_SERVERS, { namespace: "app" });

    it("reads the same key on the retry of a single-key read", async () => {
      await memcachedPersistent({}, async (plain) => {
        await plain.flush();
        await plain.set("app:x", "right", 0, { raw: true });
        await plain.set("app:app:x", "wrong", 0, { raw: true });
        const dc = namespacedClient();

        try {
          await withOneTransientFailure(dc, async (seen) => {
            expect(bytes(await dc.get("x", { raw: true }))).toBe("right");
            expect(seen.length).toBe(2);
            expect(seen[1][1]).toBe(seen[0][1]);
          });
        } finally {
          await dc.close();
        }
      });
    });

    it("writes the same key on the retry of a single-key write", async () => {
      await memcachedPersistent({}, async (plain) => {
        await plain.flush();
        const dc = namespacedClient();

        try {
          await withOneTransientFailure(dc, async () => {
            await dc.set("x", "value", 0, { raw: true });
          });

          expect(bytes(await plain.get("app:x", { raw: true }))).toBe("value");
          expect(await plain.get("app:app:x", { raw: true })).toBeNull();
        } finally {
          await dc.close();
        }
      });
    });

    it("reads the same keys on the retry of a single-server get_multi", async () => {
      await memcachedPersistent({}, async (plain) => {
        await plain.flush();
        await plain.set("app:x", "right-x", 0, { raw: true });
        await plain.set("app:y", "right-y", 0, { raw: true });
        await plain.set("app:app:x", "wrong", 0, { raw: true });
        const dc = namespacedClient();

        try {
          await withOneTransientFailure(dc, async (seen) => {
            const result = (await dc.getMulti("x", "y", { reqOptions: { raw: true } }))!;
            expect(Object.fromEntries([...result].map(([k, v]) => [k, bytes(v)]))).toEqual({
              x: "right-x",
              y: "right-y",
            });
            expect(seen[1][1]).toEqual(seen[0][1]);
          });
        } finally {
          await dc.close();
        }
      });
    });

    it("reads the same key on the retry of get_with_metadata and fetch_with_lock", async () => {
      await memcachedPersistent({}, async (plain) => {
        await plain.flush();
        await plain.set("app:x", "right", 0, { raw: true });
        await plain.set("app:app:x", "wrong", 0, { raw: true });
        const dc = namespacedClient();

        try {
          await withOneTransientFailure(dc, async () => {
            expect(bytes((await dc.getWithMetadata("x", { raw: true })).value)).toBe("right");
          });
          await withOneTransientFailure(dc, async () => {
            const reqOptions = { raw: true };
            expect(bytes(await dc.fetchWithLock("x", { reqOptions }, () => "computed"))).toBe(
              "right",
            );
          });
        } finally {
          await dc.close();
        }
      });
    });
  });
});
