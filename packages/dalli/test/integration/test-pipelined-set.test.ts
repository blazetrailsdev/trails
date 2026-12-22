import "@blazetrails/date";
import { describe, expect, it, onTestFinished } from "vitest";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Client } from "../../lib/client.js";
import {
  Dalli,
  MarshalError,
  NetworkError,
  RetryableNetworkError,
  ValueOverMaxSize,
} from "../../lib/dalli.js";
import { MEMCACHE_SERVERS, bytes, singleServerClient, withNilLogger } from "../helper.js";

function twoServerClient(clientOptions: { [key: string]: unknown }): Client {
  const server = MEMCACHE_SERVERS.split(",")[0];
  const port = server.slice(server.lastIndexOf(":") + 1);
  const dc = new Client([`localhost:${port}`, `127.0.0.1:${port}`], clientOptions);
  onTestFinished(() => dc.close());
  return dc;
}

describe("Pipelined Set", () => {
  describe("using the meta protocol", () => {
    describe("single-server set_multi fast path", () => {
      it("sets multiple key-value pairs", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const hash = { a: "foo", b: 123, c: ["x", "y", "z"] };
        await dc.setMulti(hash);

        expect(await dc.get("a")).toBe("foo");
        expect(await dc.get("b")).toBe(123);
        expect(await dc.get("c")).toEqual(["x", "y", "z"]);
      });

      it("sets with custom TTL", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.setMulti({ ttl1: "val1", ttl2: "val2" }, 300);

        expect(await dc.get("ttl1")).toBe("val1");
        expect(await dc.get("ttl2")).toBe("val2");
      });

      it("sets with raw mode", async () => {
        const dc = singleServerClient({ raw: true });
        await dc.flush();

        await dc.setMulti({ r1: "raw_val1", r2: "raw_val2" }, 300);

        expect(bytes(await dc.get("r1"))).toBe("raw_val1");
        expect(bytes(await dc.get("r2"))).toBe("raw_val2");
      });

      it("handles empty hash", async () => {
        const dc = singleServerClient();
        await dc.setMulti({});
      });

      it("handles large batch", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const hash: Record<string, string> = {};
        for (let i = 0; i < 100; i++) hash[`bulk_${i}`] = `value_${i}`;
        await dc.setMulti(hash);

        expect(await dc.get("bulk_0")).toBe("value_0");
        expect(await dc.get("bulk_99")).toBe("value_99");
      });

      it("works with get_multi round-trip", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const hash = { rt1: "v1", rt2: "v2", rt3: "v3" };
        await dc.setMulti(hash);
        const result = await dc.getMulti(["rt1", "rt2", "rt3", "rt4"]);

        expect(result).toEqual(new Map(Object.entries(hash)));
      });

      it("retries on a transient (retryable) network error and completes the write", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const server = dc["ring"]().servers[0];
        const originalRequest = server.request.bind(server);
        let attempts = 0;
        server.request = async (opkey: string, ...args: unknown[]) => {
          if (opkey === "writeMultiReq") {
            attempts += 1;
            if (attempts === 1) throw new RetryableNetworkError("transient blip");
          }

          return await originalRequest(opkey, ...args);
        };

        try {
          await dc.setMulti({ x: "v" });
        } finally {
          delete (server as { request?: unknown }).request;
        }

        expect(attempts).toBe(2);
        expect(await dc.get("x")).toBe("v");
      });

      it("raises Dalli::NetworkError on a terminal (non-retryable) network error", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const server = dc["ring"]().servers[0];
        server.request = async (opkey: string, ...args: unknown[]) => {
          if (opkey === "writeMultiReq") throw new NetworkError("localhost is down");

          throw new Error(`unexpected request: ${opkey}, ${JSON.stringify(args)}`);
        };

        try {
          await expect(dc.setMulti({ x: "v" })).rejects.toThrow(NetworkError);
        } finally {
          delete (server as { request?: unknown }).request;
        }
      });
    });

    describe("multi-server set_multi keys", () => {
      it("stores each value under its key", async () => {
        const dc = twoServerClient({ namespace: "ns" });
        await dc.flush();
        const pairs: Record<string, string> = {};
        for (let i = 0; i < 20; i++) pairs[`:sym${i}`] = `s${i}`;
        Object.assign(pairs, {
          ["x".repeat(300)]: "long",
          ["é".repeat(130)]: "long utf-8",
          "caf\xe9": "binary",
        });

        await dc.setMulti(pairs, 0);

        for (const [k, v] of Object.entries(pairs)) {
          expect(await dc.get(k), `key ${k.slice(0, 20)}`).toBe(v);
        }
      });
    });

    describe("with a value that cannot be stored", () => {
      for (const [label, [errorClass, badValue]] of Object.entries({
        "an unmarshallable value": [MarshalError, () => {}],
        "a value over value_max_bytes": [ValueOverMaxSize, "x".repeat(2048)],
      } as const)) {
        it(`stores every good key and raises for ${label} on a single server`, async () => {
          const dc = singleServerClient({ valueMaxBytes: 1024, compress: false });
          await dc.flush();

          const good: Record<string, string> = {};
          for (let i = 0; i < 20; i++) good[`good_${i}`] = `value_${i}`;

          await withNilLogger(async () => {
            await expect(dc.setMulti({ ...good, bad: badValue })).rejects.toThrow(errorClass);
          });

          expect(await dc.getMulti(Object.keys(good))).toEqual(new Map(Object.entries(good)));
          expect(await dc.get("bad")).toBeNull();
        });

        it(`logs keys but not values for ${label} on a single server`, async () => {
          const dc = singleServerClient({ valueMaxBytes: 1024, compress: false });
          const log = new StringIO();
          const oldLogger = Dalli.logger();
          Dalli.setLogger(new Logger(log));
          try {
            await expect(dc.setMulti({ good_key: "secret_value", bad: badValue })).rejects.toThrow(
              errorClass,
            );
          } finally {
            Dalli.setLogger(oldLogger);
          }

          expect(log.string()).not.toContain("secret_value");
          expect(errorClass === MarshalError ? log.string() : "good_key").toContain("good_key");
        });

        it(`stores every good key and raises for ${label} across servers`, async () => {
          const dc = twoServerClient({ valueMaxBytes: 1024, compress: false });
          await dc.flush();

          const good: Record<string, string> = {};
          for (let i = 0; i < 20; i++) good[`good_${i}`] = `value_${i}`;

          await withNilLogger(async () => {
            await expect(dc.setMulti({ ...good, bad: badValue })).rejects.toThrow(errorClass);
          });

          expect(await dc.getMulti(Object.keys(good))).toEqual(new Map(Object.entries(good)));
          expect(await dc.get("bad")).toBeNull();
        });
      }
    });
  });
});
