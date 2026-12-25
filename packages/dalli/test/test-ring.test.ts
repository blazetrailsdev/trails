import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbAryBsearchIndex } from "@blazetrails/ruby-compat/array";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import type { Client } from "../lib/client.js";
import { RingError } from "../lib/dalli.js";
import type { Base } from "../lib/protocol/base.js";
import { Ring } from "../lib/ring.js";
import { assertError, withClosedClient } from "./helper.js";
import { memcached } from "./utils/memcached-manager.js";

type Entry = NonNullable<Ring["continuum"]>[number];

function countingRing({ alive = true } = {}): [Ring, Map<Base, number>] {
  const ring = new Ring(["localhost:12345", "localhost:12346"], {});
  const calls = new Map<Base, number>();
  for (const server of ring.servers) {
    server.isAlive = async () => {
      calls.set(server, (calls.get(server) ?? 0) + 1);
      return alive;
    };
  }
  return [ring, calls];
}

function searchedServer(ring: Ring, hash: number): Base {
  const continuum = ring.continuum as Entry[];
  const idx = rbAryBsearchIndex(continuum, (entry) => entry.value > hash);
  return continuum.at((idx ?? continuum.length) - 1)!.server;
}

function serverForHashKey(ring: Ring, hash: number): Base {
  return (ring as unknown as { serverForHashKey(h: number): Base }).serverForHashKey(hash);
}

describe("Ring", () => {
  describe("alive? checks", () => {
    it("checks each server once when grouping many keys", async () => {
      const [ring, calls] = countingRing();
      const keys = Array.from({ length: 200 }, (_, i) => `key${i}`);

      const groups = await ring.keysGroupedByServer(keys);

      expect(groups.size).toBe(2);
      expect([...groups.values()].reduce((sum, g) => sum + g.length, 0)).toBe(200);
      expect([...calls.values()]).toEqual([1, 1]);
    });

    it("checks the chosen server once per single-key lookup", async () => {
      const [ring, calls] = countingRing();

      await ring.serverForKey("test");

      expect([...calls.values()].reduce((a, b) => a + b, 0)).toBe(1);
    });

    it("groups keys under nil when no server is alive", async () => {
      const [ring] = countingRing({ alive: false });

      expect(await ring.keysGroupedByServer(["a", "b"])).toEqual(new Map([[null, ["a", "b"]]]));
    });
  });

  describe("a ring of servers", () => {
    it("have the continuum sorted by value", () => {
      const servers = ["localhost:11211", "localhost:9500"];
      const ring = new Ring(servers, {});
      let previousValue = 0;
      for (const entry of ring.continuum!) {
        expect(entry.value).toBeGreaterThan(previousValue);
        previousValue = entry.value;
      }
    });

    it("rejects servers whose weights are all zero instead of building a NaN continuum", () => {
      const build = () => new Ring(["localhost:11211:0", "localhost:9500:0"], {});
      expect(build).toThrow(ArgumentError);
      let err: Error | null = null;
      try {
        build();
      } catch (e) {
        err = e as Error;
      }

      expect(err!.message).toMatch(/Server weight must be at least 1/);
    });

    it("raise when no servers are available/defined", async () => {
      const ring = new Ring([], {});
      await assertError(RingError, /No server available/, () => ring.serverForKey("test"));
    });

    describe("containing only a single server", () => {
      it("raise correctly when it's not alive", async () => {
        const servers = ["localhost:12345"];
        const ring = new Ring(servers, {});
        await assertError(RingError, /No server available/, () => ring.serverForKey("test"));
      });

      it("return the server when it's alive", async () => {
        await memcached(19_191, async (mc) => {
          const ring = mc["ring"]();

          expect((await ring.serverForKey("test")).port).toBe(ring.servers[0].port);
        });
      });
    });

    describe("containing multiple servers", () => {
      it("raise correctly when no server is alive", async () => {
        const servers = ["localhost:12345", "localhost:12346"];
        const ring = new Ring(servers, {});
        await assertError(RingError, /No server available/, () => ring.serverForKey("test"));
      });

      it("return an alive server when at least one is alive", async () => {
        await memcached(19_191, async (mc) => {
          const ring = mc["ring"]();

          expect(await (await ring.serverForKey("test")).isAlive()).toBeTruthy();
        });
      });

      it("maps hashes to the same server as a binary search of the continuum", () => {
        for (const count of [2, 16, 50]) {
          const ports = Array.from({ length: count }, (_, i) => i + 1);
          const ring = new Ring(
            ports.map((p) => `localhost:${p}:${(p % 3) + 1}`),
            {},
          );
          const values = ring.continuum!.map((e) => e.value);
          const hashes = [
            ...values,
            ...values.map((v) => v - 1),
            ...values.map((v) => v + 1),
            0,
            2 ** 32 - 1,
            ...Array.from({ length: 2000 }, () => Math.floor(Math.random() * 2 ** 32)),
          ].filter((h) => h >= 0 && h <= 2 ** 32 - 1);

          for (const hash of hashes) {
            expect(serverForHashKey(ring, hash), `hash ${hash}`).toBe(searchedServer(ring, hash));
          }
        }
      });

      it("fails over to the server the rehashed key maps to", async () => {
        const ring = new Ring(["localhost:12345", "localhost:12346", "localhost:12347"], {});
        const dead = ring.servers[0];
        for (const s of ring.servers) s.isAlive = async () => s !== dead;

        for (let i = 0; i < 100; i++) {
          const key = `key${i}`;
          const attempts = [key, ...Array.from({ length: 19 }, (_, attempt) => `${attempt}${key}`)];
          const expected = attempts
            .map((k) => searchedServer(ring, Zlib.crc32(k)))
            .find((s) => s !== dead);

          expect(await ring.serverForKey(key)).toBe(expected);
        }
      });
    });

    it("detect when a dead server is up again", async () => {
      const aliveCount = async (dc: Client) =>
        Object.values(await dc.stats()).filter((stats) => stats != null).length;
      await memcached(19_997, async () => {
        const downRetryDelay = 0;
        const servers = "localhost:19997,localhost:19998";
        await withClosedClient(servers, { downRetryDelay }, async (dc) => {
          expect(await aliveCount(dc)).toBe(1);

          await memcached(19_998, async () => {
            expect(await aliveCount(dc)).toBe(2);
          });
        });
      });
    });
  });
});
