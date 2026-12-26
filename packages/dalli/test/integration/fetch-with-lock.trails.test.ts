import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import type { Client } from "../../lib/client.js";
import { NOT_FOUND } from "../../lib/dalli.js";
import { bytes, singleServerClient, twoServerClient, withClosedClient } from "../helper.js";
import { OP, buildReply, fakeMemcached, miss } from "../utils/memcached-mock.js";

const options = { ttl: 300, lockTtl: 30 };
const raises = () => Promise.reject(new Error("from the block"));

describe("Dalli::Client#fetch_with_lock over an add-based vivify stub", () => {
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

    expect(await Promise.race(fetches)).toBe("");
    release();
    expect((await Promise.all(fetches)).sort()).toEqual(["", "generated"]);
    expect(callCount).toBe(1);
    expect(await clients[1].fetchWithLock("k", options, () => "again")).toBe("generated");
    await clients[0].delete("k");
    expect(await clients[1].fetchWithLock("k", options, () => "again")).toBe("again");
  });

  it("takes the stub for lock_ttl, not for a vivify_ttl in req_options", async () => {
    const ttls: number[] = [];
    const { address } = await fakeMemcached((socket, request) => {
      if (request.opcode === OP.ADD) ttls.push(request.extras.readUInt32BE(4));
      socket.write(request.opcode === OP.GET ? miss(request) : buildReply(request));
    });
    const reqOptions = { vivifyTtl: 99_999, pToken: "podA" };
    await withClosedClient(address, {}, async (dc) => {
      await dc.fetchWithLock("k", { lockTtl: 30, reqOptions }, () => "x");
    });

    expect(ttls).toEqual([30]);
  });

  it("keeps the stub until lock_ttl when the block raises", async () => {
    const dc = singleServerClient();
    await dc.flush();
    const lockTtl = 2;

    await expect(dc.fetchWithLock("k", { lockTtl }, raises)).rejects.toThrow("from the block");
    expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBe("");
    await sleep(3100);
    expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBe("v");
  });

  for (const [name, remove] of [
    ["delete", (dc: Client) => dc.delete("k")],
    ["delete_multi", (dc: Client) => dc.deleteMulti(["k"])],
  ] as const) {
    it(`lets the next caller win once ${name} removes the stub of a block that raised`, async () => {
      for (const dc of [singleServerClient(), twoServerClient()]) {
        await dc.flush();
        for (const lockTtl of [30, 0]) {
          await expect(dc.fetchWithLock("k", { lockTtl }, raises)).rejects.toThrow(
            "from the block",
          );
          await remove(dc);
          expect(await dc.fetchWithLock("k", { lockTtl }, () => "v")).toBe("v");
          await remove(dc);
        }
      }
    });
  }

  it("ends the race of a get_with_metadata winner with set", async () => {
    const dc = singleServerClient();
    await dc.flush();

    expect(await dc.getWithMetadata("k", { vivifyTtl: 30 })).toMatchObject({
      value: "",
      wonRecache: true,
      lostRecache: false,
      miss: false,
    });
    expect(await dc.getWithMetadata("k")).toMatchObject({
      value: "",
      wonRecache: false,
      lostRecache: true,
      miss: false,
    });
    await dc.set("k", "v");
    expect(await dc.getWithMetadata("k")).toMatchObject({ value: "v", lostRecache: false });
    await dc.delete("k");
    expect((await dc.getWithMetadata("k", { vivifyTtl: 30 })).wonRecache).toBe(true);
  });

  it("answers the stub to every reader as an empty value", async () => {
    const dc = singleServerClient();
    await dc.flush();
    await dc.getWithMetadata("k", { vivifyTtl: 30 });

    expect(await dc.get("k")).toBe("");
    expect(await dc.getMulti("k")).toEqual(new Map([["k", ""]]));
    expect(await dc.add("k", "v")).toBe(false);
    await dc.append("k", Buffer.from([0xff]) as never);
    const appended = await dc.getWithMetadata("k");
    expect(appended.lostRecache).toBe(false);
    expect(appended.value).toBeInstanceOf(Uint8Array);
  });

  it("returns a value stored between the read and the add", async () => {
    const dc = singleServerClient();
    await dc.flush();
    const [server] = dc["ring"]().servers;
    const perform = server["perform"].bind(server);
    server["perform"] = async (...args: Parameters<typeof perform>) => {
      const response = await perform(...args);
      server["perform"] = perform;
      await server.set("k", "stored", 300, 0, null);
      return response;
    };

    expect(await dc.fetchWithLock("k", options, () => "unused")).toBe("stored");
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
    expect(await dc.fetchWithLock("k", { reqOptions }, () => "unused")).toBe("");
  });

  it("works for a raw client", async () => {
    const dc = singleServerClient({ raw: true });
    await dc.flush();

    expect(await dc.fetchWithLock("k", options, () => "v")).toBe("v");
    expect(bytes(await dc.fetchWithLock("k", options, () => "unused"))).toBe("v");
  });
});
