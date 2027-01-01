import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it, onTestFinished } from "vitest";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { Queue } from "@blazetrails/ruby-compat/queue";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Thread } from "@blazetrails/ruby-compat/thread";
import type { Client } from "../../lib/client.js";
import {
  MarshalError,
  NotPermittedMultiOpError,
  QUIET,
  ValueOverMaxSize,
} from "../../lib/dalli.js";
import type { Base } from "../../lib/protocol/base.js";
import {
  bytes,
  isOpAddsetSucceeds,
  memcachedPersistent,
  singleServerClient,
  twoServerClient,
  withNilLogger,
} from "../helper.js";

describe("Quiet behavior", () => {
  describe("using the meta protocol", () => {
    const hex = () => SecureRandom.hex(3);

    async function flushedClient(): Promise<Client> {
      const dc = twoServerClient();
      await dc.close();
      await dc.flush();
      return dc;
    }

    function assertOperator(o1: Thread, _operator: "[]", o2: string) {
      expect(o1.get(o2)).toBeTruthy();
    }

    it("supports the use of set in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, value] = [hex(), hex()];

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.set(key, value)).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(await dc.get(key)).toBe(value);
    });

    for (const [label, errorClass, badValue] of [
      ["an unmarshallable value", MarshalError, () => {}],
      ["a value over value_max_bytes", ValueOverMaxSize, "x".repeat(2048)],
    ] as const) {
      it(`keeps the other quiet writes when a set raises for ${label}`, async () => {
        const dc = singleServerClient({ valueMaxBytes: 1024 });
        await dc.flush();

        await withNilLogger(() =>
          dc.quiet(async () => {
            await dc.set("quiet_a", 1);
            await expect(dc.set("quiet_b", badValue)).rejects.toThrow(errorClass);
            await dc.set("quiet_c", 3);
          }),
        );

        expect(await dc.get("quiet_a")).toBe(1);
        expect(await dc.get("quiet_b")).toBeNull();
        expect(await dc.get("quiet_c")).toBe(3);

        expect(await dc.set("quiet_d", 4)).toBeTruthy();
        expect(await dc.get("quiet_d")).toBe(4);
      });
    }

    it("supports the use of add in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, existing, oldvalue, value] = [hex(), SecureRandom.hex(4), hex(), hex()];
      await dc.set(existing, oldvalue);

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.add(key, value)).toBeNull();

        expect(await dc.add(existing, value)).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(await dc.get(key)).toBe(value);
      expect(await dc.get(existing)).toBe(oldvalue);
    });

    it("supports the use of replace in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, nonexistent, oldvalue, value] = [hex(), SecureRandom.hex(4), hex(), hex()];
      await dc.set(key, oldvalue);

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.replace(key, value)).toBeNull();

        expect(await dc.replace(nonexistent, value)).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(await dc.get(key)).toBe(value);
      expect(await dc.get(nonexistent)).toBeNull();
    });

    it("supports the use of delete in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, existing, value] = [hex(), SecureRandom.hex(4), hex()];
      await dc.set(existing, value);

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.delete(existing)).toBeNull();

        expect(await dc.delete(key)).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(await dc.get(existing)).toBeNull();
      expect(await dc.get(key)).toBeNull();
    });

    it("supports the use of append in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, value] = [hex(), hex()];
      await dc.set(key, value, 90, { raw: true });

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.append(key, "abc")).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(bytes(await dc.get(key))).toBe(`${value}abc`);
    });

    it("supports the use of prepend in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, value] = [hex(), hex()];
      await dc.set(key, value, 90, { raw: true });

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.prepend(key, "abc")).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(bytes(await dc.get(key))).toBe(`abc${value}`);
    });

    it("supports the use of incr in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, value, incr] = [hex(), "546", 134];
      await dc.set(key, value, 90, { raw: true });

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.incr(key, incr)).toBeNull();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(Number(bytes(await dc.get(key)))).toBe(680);
    });

    it("supports the use of decr in a quiet block", async () => {
      const dc = await flushedClient();
      const [key, value, incr] = [hex(), "546", 134];
      await dc.set(key, value, 90, { raw: true });

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        expect(await dc.decr(key, incr)).toBeNull();
      });

      expect(Number(bytes(await dc.get(key)))).toBe(412);
    });

    it("supports the use of flush in a quiet block", async () => {
      const dc = await flushedClient();
      onTestFinished(async () => void (await dc.flush()));

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.quiet(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        const arr = await dc.flush(90);

        expect(arr.length).toBe(2);
        expect(arr.every((r) => r === null)).toBeTruthy();
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();
    });

    it("does not corrupt the underlying response buffer when a memcached error occurs in a quiet block", async () => {
      const dc = await flushedClient();
      await dc.set("a", "av");
      await dc.set("b", "bv");

      expect(await dc.get("a")).toBe("av");
      expect(await dc.get("b")).toBe("bv");

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.multi(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        await dc.delete("non_existent_key");
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();

      expect(await dc.get("a")).toBe("av");
      expect(await dc.get("b")).toBe("bv");
    });

    it("raises an error if an invalid operation is used in a multi block", async () => {
      const dc = await flushedClient();
      await dc.set("a", "av");
      await dc.set("b", "bv");

      expect(await dc.get("a")).toBe("av");
      expect(await dc.get("b")).toBe("bv");

      expect(Thread.current().get(QUIET)).toBeFalsy();
      await dc.multi(async () => {
        assertOperator(Thread.current(), "[]", QUIET);

        await expect(dc.get("a")).rejects.toThrow(NotPermittedMultiOpError);
      });

      expect(Thread.current().get(QUIET)).toBeFalsy();
    });

    describe("on a multi-server ring", () => {
      function recordNoops(client: Client): string[] {
        const noops: string[] = [];
        for (const server of client["ring"]().servers) {
          const original = server.request.bind(server);
          server.request = async (opkey: string, ...args: unknown[]) => {
            if (opkey === "noop") noops.push(server.name);
            return await original(opkey, ...args);
          };
        }
        return noops;
      }

      async function keyOn(client: Client, server: Base, prefix = "key"): Promise<string> {
        for (let i = 1; ; i++) {
          if ((await client["ring"]().serverForKey(`${prefix}${i}`)) === server)
            return `${prefix}${i}`;
        }
      }

      it("only sends the terminating noop to servers that received quiet requests", async () => {
        const dc = await flushedClient();
        const [first, second] = dc["ring"]().servers;
        const key = await keyOn(dc, first);
        const noops = recordNoops(dc);

        await dc.quiet(() => dc.set(key, "v"));

        expect(noops).toEqual([first.name]);
        expect(await dc.get(key)).toBe("v");
        expect(first.isQuietResponsesPending()).toBeFalsy();
        expect(second.isQuietResponsesPending()).toBeFalsy();
      });

      it("sends no noop when the block makes no requests", async () => {
        const dc = await flushedClient();
        const noops = recordNoops(dc);

        await dc.quiet(() => null);

        expect(noops).toBeEmpty();
      });

      it("does not corrupt later reads when quiet deletes miss on several servers", async () => {
        const dc = await flushedClient();
        const [first, second] = dc["ring"]().servers;
        const [a, b] = [await keyOn(dc, first), await keyOn(dc, second)];
        await dc.set(a, "av");
        await dc.set(b, "bv");

        await dc.multi(async () => {
          await dc.delete(await keyOn(dc, first, "missing"));
          await dc.delete(await keyOn(dc, second, "missing"));
        });

        expect(await dc.get(a)).toBe("av");
        expect(await dc.get(b)).toBe("bv");
      });
    });

    describe("with a client shared across threads and fibers", () => {
      async function sharedClient(): Promise<Client> {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("existing", "old");
        await dc.set("k3", "value3");
        return dc;
      }

      async function startQuietThread(client: Client, quietRequests?: () => Promise<unknown>) {
        const [entered, release] = [new Queue<true>(), new Queue<true>()];
        const thread = new Thread(async () => {
          await client.quiet(async () => {
            await client.add("existing", "new");
            await quietRequests?.();
            entered.push(true);
            await release.pop();
          });
          return "finished";
        });
        await entered.pop();
        return [thread, release] as const;
      }

      it("gives another thread its own replies while a quiet block has replies pending", async () => {
        const dc = await sharedClient();
        const [thread, release] = await startQuietThread(dc);

        expect(isOpAddsetSucceeds(await dc.set("k2", "v2"))).toBeTruthy();
        expect(await dc.get("k3")).toBe("value3");
        expect(await dc.get("k2")).toBe("v2");
        expect(await dc.get("missing")).toBeNull();

        release.push(true);

        expect(await thread.value()).toBe("finished");
        expect(await dc.get("existing")).toBe("old");
        expect(await dc.get("k3")).toBe("value3");
        expect(await dc.get("k2")).toBe("v2");
      });

      it("sends no noop at the end of the block when another thread already read its replies", async () => {
        const dc = await sharedClient();
        const server = dc["ring"]().servers[0];
        const [thread, release] = await startQuietThread(dc);

        expect(await dc.get("k3")).toBe("value3");
        expect(server.isQuietResponsesPending()).toBeFalsy();

        let noops = 0;
        const original = server.noop.bind(server);
        server.noop = async (...args: unknown[]) => {
          noops += 1;
          await original(...args);
        };
        release.push(true);

        expect(await thread.value()).toBe("finished");
        expect(noops).toBe(0);
        expect(await dc.get("k3")).toBe("value3");
      });

      it("reads the replies of quiet requests made after another thread read the earlier ones", async () => {
        const dc = await sharedClient();
        const [paused, resume] = [new Queue<true>(), new Queue<true>()];
        const thread = new Thread(() =>
          dc.quiet(async () => {
            await dc.add("existing", "new");
            paused.push(true);
            await resume.pop();
            await dc.add("existing", "newer");
            await dc.set("later", "later-value");
            paused.push(true);
            await resume.pop();
          }),
        );

        await paused.pop();

        expect(await dc.get("k3")).toBe("value3");
        resume.push(true);
        await paused.pop();

        expect(await dc.get("existing")).toBe("old");
        expect(await dc.get("later")).toBe("later-value");
        resume.push(true);
        await thread.join();

        expect(await dc.get("k3")).toBe("value3");
      });

      const keys = Array.from({ length: 20 }, (_, i) => `multi${i}`);
      const expected = new Map(keys.map((k) => [k, `v-${k}`]));

      it("returns exactly the requested keys from a get_multi in another thread", async () => {
        const dc = await sharedClient();
        for (const [k, v] of expected) await dc.set(k, v);
        const [thread, release] = await startQuietThread(dc);

        const yielded = new Map<string, unknown>();
        await dc.getMulti([...keys, "missing"], (k, v) => yielded.set(k, v));

        expect(yielded).toEqual(expected);
        expect(await dc.get("k3")).toBe("value3");

        release.push(true);
        await thread.join();

        expect(await dc.getMulti([...keys, "missing"])).toEqual(expected);
      });

      it("returns exactly the requested keys from a single-server get_multi in another thread", async () => {
        const dc = await sharedClient();
        for (const [k, v] of expected) await dc.set(k, v);
        const [thread, release] = await startQuietThread(dc);

        expect(await dc.getMulti([...keys, "missing"])).toEqual(expected);
        expect(await dc.get("k3")).toBe("value3");

        release.push(true);
        await thread.join();

        expect(await dc.get("k3")).toBe("value3");
      });

      it("gives another thread its own replies while a quiet incr of a base64 key is pending", async () => {
        const dc = await sharedClient();
        const counter = "counter with space";
        await dc.incr(counter, 1, null, 5);
        const [thread, release] = await startQuietThread(dc, () => dc.incr(counter, 1, null, 5));

        expect(await dc.get("k3")).toBe("value3");
        expect(isOpAddsetSucceeds(await dc.set("k2", "v2"))).toBeTruthy();
        expect(await dc.get("k2")).toBe("v2");

        release.push(true);
        await thread.join();

        expect(await dc.incr(counter, 1)).toBe(7);
        expect(await dc.get("k3")).toBe("value3");
      });

      it("gives another fiber its own replies while a quiet block has replies pending", async () => {
        const dc = await sharedClient();
        const fiber = new Fiber(async () => {
          await dc.quiet(async () => {
            await dc.add("existing", "new");
            await Fiber.yield("in_quiet_block");
          });
          return "finished";
        });

        expect(await fiber.resume()).toBe("in_quiet_block");
        expect(Thread.current().get(QUIET)).toBeFalsy();

        expect(isOpAddsetSucceeds(await dc.set("k2", "v2"))).toBeTruthy();
        expect(await dc.get("k3")).toBe("value3");
        expect(await dc.get("k2")).toBe("v2");

        expect(await fiber.resume()).toBe("finished");
        expect(await dc.get("existing")).toBe("old");
        expect(await dc.get("k3")).toBe("value3");
      });
    });

    describe("quiet? method", () => {
      it("has protocol instances that respond to quiet?", async () => {
        await memcachedPersistent({}, async (dc) => {
          expect(dc["ring"]().servers[0]).toRespondTo("isQuiet");
        });
      });

      it("has protocol instances that respond to multi?", async () => {
        await memcachedPersistent({}, async (dc) => {
          expect(dc["ring"]().servers[0]).toRespondTo("isMulti");
        });
      });
    });
  });
});
