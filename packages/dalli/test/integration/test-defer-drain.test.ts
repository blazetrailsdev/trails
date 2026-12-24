import { describe, expect, it } from "vitest";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import type { Client, ClientOptions } from "../../lib/client.js";
import type { Base } from "../../lib/protocol/base.js";
import { isOpAddsetSucceeds, twoServerClient } from "../helper.js";

describe("defer_drain behavior", () => {
  describe("using the meta protocol", () => {
    const hex = () => SecureRandom.hex(3);
    const servers = (client: Client): Base[] => client["ring"]().servers;
    const isPending = (client: Client) => servers(client).some((s) => s.isQuietResponsesPending());

    async function deferredClient(options: ClientOptions = { deferDrain: true }): Promise<Client> {
      const dc = twoServerClient(options);
      await dc.close();
      await dc.flush();
      return dc;
    }

    function countNoopBarriers(client: Client): { sum: number } {
      const counts = { sum: 0 };
      for (const server of servers(client)) {
        const noop = server.noop.bind(server);
        server.noop = async (...args) => {
          counts.sum += 1;
          await noop(...args);
        };
      }
      return counts;
    }

    async function keyOn(client: Client, server: Base, prefix: string): Promise<string> {
      for (let i = 1; ; i++) {
        if ((await client["ring"]().serverForKey(`${prefix}${i}`)) === server) return prefix + i;
      }
    }

    it("defers the drain for quiet writes and reconciles before the next read", async () => {
      const dc = await deferredClient();
      const [key, value] = [hex(), hex()];
      expect(await dc.quiet(() => dc.set(key, value))).toBeNull();
      expect(await dc.get(key)).toBe(value);
    });

    it("coalesces many quiet mutations across separate quiet blocks", async () => {
      const dc = await deferredClient();
      const pairs = Array.from({ length: 25 }, () => [SecureRandom.hex(4), SecureRandom.hex(4)]);
      for (const [k, v] of pairs) expect(await dc.quiet(() => dc.set(k, v))).toBeNull();
      for (const [k, v] of pairs) expect(await dc.get(k)).toBe(v);
    });

    it("reconciles pending quiet writes before a non-quiet mutation that reads a response", async () => {
      const dc = await deferredClient();
      const [quietKey, quietValue, directKey, directValue] = [hex(), hex(), hex(), hex()];
      await dc.quiet(() => dc.set(quietKey, quietValue));
      expect(isOpAddsetSucceeds(await dc.set(directKey, directValue))).toBeTruthy();
      expect(await dc.get(quietKey)).toBe(quietValue);
      expect(await dc.get(directKey)).toBe(directValue);
    });

    it("does not corrupt the response stream when a quiet write errors", async () => {
      const dc = await deferredClient();
      await dc.set("a", "av");
      await dc.set("b", "bv");
      expect(await dc.quiet(() => dc.delete("non_existent_key"))).toBeNull();
      expect(await dc.get("a")).toBe("av");
      expect(await dc.get("b")).toBe("bv");
    });

    it("supports quiet deletes with deferred flushing", async () => {
      const dc = await deferredClient();
      const [existing, missing] = [SecureRandom.hex(4), SecureRandom.hex(4)];
      await dc.set(existing, "present");
      await dc.quiet(async () => {
        expect(await dc.delete(existing)).toBeNull();
        expect(await dc.delete(missing)).toBeNull();
      });
      expect(await dc.get(existing)).toBeNull();
      expect(await dc.get(missing)).toBeNull();
    });

    it("drains pending responses explicitly via drain_deferred_responses", async () => {
      const dc = await deferredClient();
      const [key, value] = [hex(), hex()];
      await dc.quiet(() => dc.set(key, value));
      await dc.drainDeferredResponses();
      expect(await dc.get(key)).toBe(value);
    });

    it("clears the pending flag so the next read requires no implicit drain", async () => {
      const dc = await deferredClient();
      const [key, value] = [hex(), hex()];
      await dc.quiet(() => dc.set(key, value));
      expect(isPending(dc)).toBeTruthy();
      await dc.drainDeferredResponses();
      expect(isPending(dc)).toBeFalsy();
      expect(await dc.get(key)).toBe(value);
    });

    it("is a no-op to drain_deferred_responses when nothing is pending", async () => {
      const dc = await deferredClient();
      const [key, value] = [hex(), hex()];
      await dc.set(key, value);
      await dc.drainDeferredResponses();
      expect(await dc.get(key)).toBe(value);
    });

    it("still drains at the end of the block when defer_drain is off", async () => {
      const dc = await deferredClient({});
      const noopCounts = countNoopBarriers(dc);
      await dc.quiet(() => dc.set(hex(), "v"));
      expect(noopCounts.sum).toBe(1);
      expect(isPending(dc)).toBeFalsy();
    });

    it("drains only the server a later request goes to", async () => {
      const dc = await deferredClient();
      const [first, second] = servers(dc);
      const written = await keyOn(dc, first, "w");
      const read = await keyOn(dc, second, "r");
      await dc.set(read, "rv");
      await dc.quiet(() => dc.set(written, "wv"));
      expect(first.isQuietResponsesPending()).toBeTruthy();
      expect(await dc.get(read)).toBe("rv");
      expect(first.isQuietResponsesPending()).toBeTruthy();
      expect(await dc.get(written)).toBe("wv");
      expect(first.isQuietResponsesPending()).toBeFalsy();
    });

    it("pipelines set_multi across servers without a per-key round-trip under defer_drain", async () => {
      const dc = await deferredClient();
      const pairs = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`mk${i}`, `mv${i}`]));
      const noopCounts = countNoopBarriers(dc);
      await dc.setMulti(pairs);
      expect(noopCounts.sum).toBeLessThanOrEqual(servers(dc).length);
      for (const [k, v] of Object.entries(pairs)) expect(await dc.get(k)).toBe(v);
    });
  });
});
