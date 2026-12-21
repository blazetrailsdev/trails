import { describe, expect, it } from "vitest";
import { memcachedPersistent } from "../helper.js";

describe("memcached admin commands", () => {
  describe("using the meta protocol", () => {
    describe("stats", () => {
      it("support stats", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("a", "1234567890".repeat(100_000));
          await dc.get("a");

          let stats = await dc.stats();
          let servers = Object.keys(stats);

          expect(servers.some((s) => Number.parseInt(stats[s]!["get_hits"]) !== 0)).toBeTruthy();

          const statsItems = await dc.stats("items");
          servers = Object.keys(statsItems);

          expect(
            servers.every((s) =>
              Object.keys(statsItems[s]!).some((key) => /items:[0-9]+:number/.test(key)),
            ),
          ).toBeTruthy();

          const statsSlabs = await dc.stats("slabs");
          servers = Object.keys(statsSlabs);

          expect(
            servers.every((s) => Object.keys(statsSlabs[s]!).some((k) => k === "active_slabs")),
          ).toBeTruthy();

          const results = await dc.resetStats();

          expect(results.every((x) => x)).toBeTruthy();
          stats = await dc.stats();
          servers = Object.keys(stats);

          for (const s of servers) {
            expect(Number.parseInt((await dc.stats())[s]!["get_hits"])).toBe(0);
          }
        });
      });
    });

    describe("version", () => {
      it("support version operation", async () => {
        await memcachedPersistent({}, async (dc) => {
          const v = await dc.version();
          const servers = Object.keys(v);

          expect(servers.some((s) => v[s] != null)).toBeTruthy();
        });
      });
    });
  });
});
