import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Client } from "../lib/client.js";
import type { Base } from "../lib/protocol/base.js";
import "./helper.js";

function assertOperator(o1: Record<string, unknown>, _operator: "[]", o2: string): void {
  expect(o1[o2]).toBeTruthy();
}

describe("Dalli client options", () => {
  it("not warn about valid options", () => {
    const dc = new Client("foo", { compress: true });

    assertOperator(dc["_options"], "[]", "compress");
  });

  describe("caller options hash", () => {
    it("does not mutate the hash passed in", () => {
      const opts = { expiresIn: "5", namespace: "ns" };
      const dc = new Client("foo", opts);

      expect(opts).toEqual({ expiresIn: "5", namespace: "ns" });
      expect(dc["_options"].expiresIn).toBe(5);
    });

    it("accepts a frozen options hash", () => {
      const dc = new Client("foo", Object.freeze({ expiresIn: "5" }));

      expect(dc["_options"].expiresIn).toBe(5);
    });

    it("is not affected by later changes to the hash passed in", () => {
      const opts = { expiresIn: 5, compress: false };
      const dc = new Client("foo", opts);
      opts.expiresIn = 10;
      opts.compress = true;

      expect(dc["_options"].expiresIn).toBe(5);
      expect(dc["_options"].compress).toBeFalsy();
    });
  });

  describe("servers configuration", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("default to localhost:11211", async () => {
      vi.stubEnv("MEMCACHE_SERVERS", undefined);
      let dc = new Client();
      let ring = dc["ring"]();
      const s1 = ring.servers[0].hostname;

      expect(ring.servers.length).toBe(1);
      await dc.close();

      dc = new Client("localhost:11211");
      ring = dc["ring"]();
      const s2 = ring.servers[0].hostname;

      expect(ring.servers.length).toBe(1);
      await dc.close();

      dc = new Client(["localhost:11211"]);
      ring = dc["ring"]();
      const s3 = ring.servers[0].hostname;

      expect(ring.servers.length).toBe(1);
      await dc.close();

      expect(s1).toBe("127.0.0.1");
      expect(s3).toBe(s2);
    });

    it("accept comma separated string", () => {
      const dc = new Client("server1.example.com:11211,server2.example.com:11211");
      const ring = dc["ring"]();

      expect(ring.servers.length).toBe(2);
      const [s1, s2] = ring.servers.map((s: Base) => s.hostname);

      expect(s1).toBe("server1.example.com");
      expect(s2).toBe("server2.example.com");
    });

    it("accept array of servers", () => {
      const dc = new Client(["server1.example.com:11211", "server2.example.com:11211"]);
      const ring = dc["ring"]();

      expect(ring.servers.length).toBe(2);
      const [s1, s2] = ring.servers.map((s: Base) => s.hostname);

      expect(s1).toBe("server1.example.com");
      expect(s2).toBe("server2.example.com");
    });

    it("raises error when servers is a Hash", () => {
      expect(() => new Client({ hosts: "server1.example.com" })).toThrow(ArgumentError);
    });
  });

  describe("keepalive timing", () => {
    it("accepts Integers in range, and false for keepalive_idle", () => {
      const dc = new Client("foo", { keepaliveIdle: 60, keepaliveInterval: 15, keepaliveCount: 5 });

      expect(dc["_options"].keepaliveIdle).toBe(60);
      new Client("foo", { keepaliveIdle: false });
      new Client("foo", {
        keepaliveIdle: 32_767,
        keepaliveInterval: 32_767,
        keepaliveCount: 127,
      });
    });

    for (const [name, value] of [
      ["keepaliveIdle", 0],
      ["keepaliveIdle", 32_768],
      ["keepaliveIdle", 60.5],
      ["keepaliveIdle", "60"],
      ["keepaliveIdle", true],
      ["keepaliveInterval", 0],
      ["keepaliveInterval", false],
      ["keepaliveCount", 128],
      ["keepaliveCount", -1],
    ] as const) {
      it(`rejects ${name}: ${rbInspect(value)} when the client is created`, () => {
        let error: unknown = null;
        expect(() => {
          try {
            new Client("foo", { [name]: value });
          } catch (e) {
            error = e;
            throw e;
          }
        }).toThrow(ArgumentError);

        expect((error as Error).message).toContain(name);
      });
    }
  });
});
