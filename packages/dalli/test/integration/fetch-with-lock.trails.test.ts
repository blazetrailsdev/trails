import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { NOT_FOUND } from "../../lib/dalli.js";
import { bytes, singleServerClient } from "../helper.js";

const options = { ttl: 300, lockTtl: 30 };

describe("Dalli::Client#fetch_with_lock over an add-based lock key", () => {
  it("runs the block once for two clients, and the loser does not wait", async () => {
    const clients = [singleServerClient(), singleServerClient()];
    await clients[0].flush();
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let callCount = 0;
    const fetches = clients.map((dc) =>
      dc.fetchWithLock("k", options, async () => {
        callCount += 1;
        await released;
        return "generated";
      }),
    );

    expect(await Promise.race(fetches)).toBeNull();
    release();
    expect((await Promise.all(fetches)).sort()).toEqual(["generated", null]);
    expect(callCount).toBe(1);
    expect(await clients[1].fetchWithLock("k", options, () => "again")).toBe("generated");
    await clients[0].delete("k");
    expect(await clients[1].fetchWithLock("k", options, () => "again")).toBe("again");
  });

  it("keeps the lock key until lock_ttl when the block raises", async () => {
    const dc = singleServerClient();
    await dc.flush();
    const lockTtl = 2;
    const raises = () => Promise.reject(new Error("from the block"));

    await expect(dc.fetchWithLock("k", { lockTtl }, raises)).rejects.toThrow("from the block");
    expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBeNull();
    await dc.delete("k");
    expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBeNull();
    await sleep(3100);
    expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBe("v");
  });

  it("returns a value stored between the read and the add, and releases the lock key", async () => {
    const dc = singleServerClient();
    await dc.flush();
    const [server] = dc["ring"]().servers;
    const add = server.add.bind(server);
    server.add = async (...args: Parameters<typeof add>) => {
      await server.set("k", "stored", 300, 0, null);
      return await add(...args);
    };

    expect(await dc.fetchWithLock("k", options, () => "unused")).toBe("stored");
    expect(await dc.get(server.lockKey("k"), { raw: true })).toBeNull();
  });

  it("stores the value under the namespaced key it read, a truncated one included", async () => {
    const plain = singleServerClient();
    await plain.flush();
    const dc = singleServerClient({ namespace: "app" });

    for (const key of ["k", "k".repeat(300)]) {
      expect(await dc.fetchWithLock(key, options, () => "v1")).toBe("v1");
      expect(await dc.fetchWithLock(key, options, () => "v2")).toBe("v1");
      expect(await dc.get(key)).toBe("v1");
    }
    expect(await plain.get("app:k")).toBe("v1");
  });

  it("takes the block in the options slot, and reads a Proc namespace before running it", async () => {
    let namespace = "old";
    const dc = singleServerClient({ namespace: () => namespace });
    await dc.flush();

    expect(await dc.fetchWithLock("k", () => (namespace = "new"))).toBe("new");
    expect(await dc.get("k")).toBe("new");
  });

  it("treats a stored nil as a hit and never answers NOT_FOUND to a loser", async () => {
    const dc = singleServerClient();
    await dc.flush();
    await dc.set("nil", null);
    const reqOptions = { cacheNils: true };

    expect(await dc.fetchWithLock("nil", options, () => "unused")).toBeNull();
    expect((await dc.getWithMetadata("k", reqOptions)).value).toBe(NOT_FOUND);
    expect((await dc.getWithMetadata("k", { vivifyTtl: 30 })).wonRecache).toBe(true);
    expect(await dc.fetchWithLock("k", { reqOptions }, () => "unused")).toBeNull();
  });

  it("works for a raw client", async () => {
    const dc = singleServerClient({ raw: true });
    await dc.flush();

    expect(await dc.fetchWithLock("k", options, () => "v")).toBe("v");
    expect(bytes(await dc.fetchWithLock("k", options, () => "unused"))).toBe("v");
  });
});
