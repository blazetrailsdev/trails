import { describe, expect, it } from "vitest";
import { isOpCasSucceeds, memcachedPersistent } from "../helper.js";

describe("concurrent behavior", () => {
  describe("using the meta protocol", () => {
    it("supports multithreaded access", { timeout: 60_000 }, async () => {
      await memcachedPersistent({}, async (cache) => {
        await cache.flush();
        const workers: Promise<void>[] = [];

        await cache.set("f", "zzz");

        expect(
          isOpCasSucceeds(await cache.cas("f", (value: unknown) => `${value as string}z`)),
        ).toBeTruthy();
        expect(await cache.get("f")).toBe("zzzz");

        for (let i = 0; i < 10; i++) {
          workers.push(
            (async () => {
              for (let j = 0; j < 100; j++) {
                await cache.set("a", 9);
                await cache.set("b", 11);
                await cache.incr("cat", 10, 0, 10);
                await cache.set("f", "zzz");
                const res = await cache.cas("f", (value: unknown) => `${value as string}z`);

                expect(res).not.toBeNull();
                expect(await cache.add("a", 11)).toBeFalsy();
                expect(Object.fromEntries((await cache.getMulti(["a", "b"]))!)).toEqual({
                  a: 9,
                  b: 11,
                });
                const inc = (await cache.incr("cat", 10)) as number;

                expect(Number(inc) % 5).toBe(0);
                await cache.decr("cat", 5);

                expect(await cache.get("b")).toBe(11);

                expect([...(await cache.getMulti("a", "b", "c"))!.keys()].sort()).toEqual([
                  "a",
                  "b",
                ]);
              }
            })(),
          );
        }

        await Promise.all(workers);
        await cache.flush();
      });
    });
  });
});
