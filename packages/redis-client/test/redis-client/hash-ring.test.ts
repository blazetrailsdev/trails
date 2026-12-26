import { type HashRing, type Pooled, RedisClient } from "@blazetrails/redis-client";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { beforeEach, describe, expect, it } from "vitest";
import type { ConfigOptions } from "@blazetrails/redis-client";
import { tcpConfig } from "../support/client-test-helper.js";

describe("RedisClient", () => {
  describe("HashRingTest", () => {
    let nodes: Pooled[];
    let ring: HashRing<Pooled>;

    const newClient = (overrides: ConfigOptions): Pooled =>
      RedisClient.config({ ...tcpConfig(), ...overrides }).newPool();

    beforeEach(async () => {
      nodes = [
        newClient({ db: 1, id: "cache-1" }),
        newClient({ db: 2, id: "cache-2" }),
        newClient({ db: 3, id: "cache-3" }),
      ];
      ring = await RedisClient.ring(nodes);
    });

    it("node for", () => {
      expect(ring.nodeFor("foo")).toBe(nodes[2]);
      expect(ring.nodeFor("bar")).toBe(nodes[0]);
      expect(ring.nodeFor("baz")).toBe(nodes[1]);

      expect(nodes[0].nodeFor("baz")).toBe(nodes[0]);
    });

    it("custom digest", async () => {
      ring = await RedisClient.ring(nodes, { digest: Digest.SHA1 });

      expect(ring.nodeFor("foo")).toBe(nodes[0]);
      expect(ring.nodeFor("bar")).toBe(nodes[2]);
      expect(ring.nodeFor("baz999")).toBe(nodes[1]);
    });

    it("nodes for", () => {
      const mapping = ring.nodesFor("foo", "bar", "baz", "egg", "spam", "plop");
      expect(mapping.size).toBe(3);

      expect(mapping.get(nodes[1])).toEqual(["baz", "spam", "plop"]);
      expect(mapping.get(nodes[0])).toEqual(["bar", "egg"]);
      expect(mapping.get(nodes[2])).toEqual(["foo"]);

      expect(ring.nodesFor(["foo", "bar", "baz", "egg", "spam", "plop"])).toEqual(mapping);

      expect(nodes[0].nodesFor("foo", "bar")).toEqual(new Map([[nodes[0], ["foo", "bar"]]]));
    });

    it("nodes", () => {
      expect(ring.nodes).toEqual(nodes);
      expect(nodes[0].nodes).toEqual([nodes[0]]);
    });
  });
});
