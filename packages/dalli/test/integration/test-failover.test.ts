import type {} from "@blazetrails/vitest-matchers";
import { setTimeout as sleep } from "node:timers/promises";
import { rbCNilClass } from "@blazetrails/ruby-compat/object";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { describe, expect, it } from "vitest";
import { DalliError, RingError } from "../../lib/dalli.js";
import { assertError, memcachedPersistent, withClosedClient } from "../helper.js";
import { memcached, memcachedKill } from "../utils/memcached-manager.js";

async function twoMemcacheds(
  [port1, port2]: [number, number],
  block: (servers: string, firstPort: number, secondPort: number) => Promise<void>,
  idleTimeout = 0,
): Promise<void> {
  const servers = `localhost:${port1},localhost:${port2}`;
  const second = () => memcached(port2, () => block(servers, port1, port2), idleTimeout);
  await memcached(port1, second, idleTimeout);
}

describe("failover", () => {
  describe("using the meta protocol", () => {
    describe("timeouts", () => {
      it("not lead to corrupt sockets", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          const value = { test: "123" };
          let timedOut = false;
          try {
            await Timeout.timeout(0.01, null, null, async () => {
              const startTime = Date.now();
              for (let i = 0; i < 10_000 && !timedOut; i++) await dc.set("test_123", value);

              if (!timedOut) throw new Error(`Did not timeout in ${Date.now() - startTime}`);
            });
          } catch (e) {
            if (!(e instanceof Timeout.Error)) throw e;
          } finally {
            timedOut = true;
          }

          expect(await dc.get("test_123")).toEqual(value);
        });
      });
    });

    describe("assuming some bad servers", () => {
      it("silently reconnect if server hiccups", async () => {
        const serverPort = 30_124;
        await memcached(serverPort, async (dc, port) => {
          await dc.set("foo", "bar");
          let foo = await dc.get("foo");

          expect(foo).toBe("bar");

          await memcachedKill(port);
          await memcached(port, async () => {
            foo = await dc.get("foo");

            expect(foo).toBeNull();

            await memcachedKill(port);
          });
        });
      });

      it("reconnects if server idles the connection", async () => {
        const reconnects = (servers: string) =>
          withClosedClient(servers, {}, async (dc) => {
            await dc.set("foo", "bar");
            await dc.set("foo2", "bar2");
            let foo = await dc.getMulti("foo", "foo2");

            expect(foo).toEqual(new Map(Object.entries({ foo: "bar", foo2: "bar2" })));

            await sleep(1500);

            foo = await dc.getMulti("foo", "foo2");

            expect(foo).toEqual(new Map(Object.entries({ foo: "bar", foo2: "bar2" })));
          });
        await twoMemcacheds([26_112, 26_887], reconnects, 1);
      });

      it("handle graceful failover", async () => {
        await twoMemcacheds([31_777, 26_113], async (servers, firstPort, secondPort) => {
          await withClosedClient(servers, {}, async (dc) => {
            await dc.set("foo", "bar");
            let foo = await dc.get("foo");

            expect(foo).toBe("bar");

            await memcachedKill(firstPort);

            await dc.set("foo", "bar");
            foo = await dc.get("foo");

            expect(foo).toBe("bar");

            await memcachedKill(secondPort);

            await assertError(RingError, /No server available/, () => dc.set("foo", "bar"));
          });
        });
      });

      it("handle them gracefully in get_multi", async () => {
        await twoMemcacheds([26_971, 26_312], async (servers, firstPort) => {
          await withClosedClient(servers, {}, async (dc) => {
            await dc.set("a", "a1");
            let result = await dc.getMulti(["a"]);

            expect(result).toEqual(new Map([["a", "a1"]]));

            await memcachedKill(firstPort);

            result = await dc.getMulti(["a"]);

            expect(result).toEqual(new Map([["a", "a1"]]));
          });
        });
      });

      it("handle graceful failover in get_multi", async () => {
        await twoMemcacheds([26_541, 26_044], async (servers, firstPort, secondPort) => {
          await withClosedClient(servers, {}, async (dc) => {
            await dc.set("foo", "foo1");
            await dc.set("bar", "bar1");
            let result = await dc.getMulti(["foo", "bar"]);

            expect(result).toEqual(new Map(Object.entries({ foo: "foo1", bar: "bar1" })));

            await memcachedKill(firstPort);

            await dc.set("foo", "foo1");
            await dc.set("bar", "bar1");
            result = await dc.getMulti(["foo", "bar"]);

            expect(result).toEqual(new Map(Object.entries({ foo: "foo1", bar: "bar1" })));

            await memcachedKill(secondPort);

            result = await dc.getMulti(["foo", "bar"]);

            expect(result).toBeEmpty();
          });
        });
      });

      it("stats it still properly report", async () => {
        await twoMemcacheds([26_547, 26_219], async (servers, firstPort, secondPort) => {
          await withClosedClient(servers, {}, async (dc) => {
            const result = await dc.stats();

            expect(result[`localhost:${firstPort}`]).toBeExactInstanceOf(Object);
            expect(result[`localhost:${secondPort}`]).toBeExactInstanceOf(Object);
          });

          await memcachedKill(firstPort);

          await withClosedClient(servers, {}, async (dc) => {
            const result = await dc.stats();

            expect(result[`localhost:${firstPort}`]).toBeExactInstanceOf(rbCNilClass);
            expect(result[`localhost:${secondPort}`]).toBeExactInstanceOf(Object);
          });

          await memcachedKill(secondPort);
        });
      });

      describe("flush", () => {
        const deadPort = 26_993;
        const serverOrders = [
          ["dead", "live"],
          ["live", "dead"],
        ] as const;

        it("returns one result per server when all are alive", async () => {
          await twoMemcacheds([26_994, 26_995], async (servers) => {
            await withClosedClient(servers, {}, async (dc) => {
              expect(await dc.flush()).toEqual([true, true]);
            });
          });
        });

        for (const order of serverOrders) {
          it(`flushes the live server and raises when the servers are ${order.join(", ")}`, async () => {
            await memcached(26_996, async (liveDc, livePort) => {
              await liveDc.set("flush_key", "value");
              const ports = { dead: deadPort, live: livePort };
              const servers = order.map((s) => `localhost:${ports[s]}`).join(",");
              await withClosedClient(servers, { socketTimeout: 0.5 }, async (dc) => {
                await expect(dc.flush()).rejects.toThrow(DalliError);
                expect(await liveDc.get("flush_key")).toBeNull();
              });
            });
          });
        }
      });
    });
  });
});
