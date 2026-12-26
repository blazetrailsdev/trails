import type {} from "@blazetrails/vitest-matchers";
import { once } from "node:events";
import type { Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import type { Client, ClientOptions } from "../../lib/client.js";
import { DalliError } from "../../lib/dalli.js";
import { bytes, memcachedPersistent, withClosedClient } from "../helper.js";
import {
  OP,
  gets,
  memcachedMock,
  miss,
  versionReply,
  type MockRequest,
} from "../utils/memcached-mock.js";

const INTERLEAVE_THRESHOLD = 10_000;
const LARGE_VALUE_BYTES = 64 * 1024;

type Pairs = Record<string, string>;

describe("requests larger than the socket buffer", () => {
  const smallBuffers = { sndbuf: 16_384 };

  function keysAndValues(count: number, valueBytes: number): Pairs {
    return Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `large-multi-get-${i}-${"k".repeat(50)}`,
        `${i}-${"v".repeat(valueBytes)}`,
      ]),
    );
  }

  const withClient = (block: (dc: Client) => Promise<void>, options: ClientOptions = {}) =>
    memcachedPersistent({ raw: true, socketTimeout: 5, socketMaxFailures: 1, ...options }, block);

  function transformValues<T>(result: Map<string, T> | null, block: (value: T) => unknown): Pairs {
    return Object.fromEntries([...result!].map(([k, v]) => [k, bytes(block(v)) as string]));
  }
  const getMulti = async (dc: Client, keys: string[]) =>
    transformValues(await dc.getMulti(keys), (value) => value);
  const getMultiWithMetadata = async (dc: Client, keys: string[]) =>
    transformValues(await dc.getMultiWithMetadata(keys), (meta) => meta.value);
  const getMultiCas = async (dc: Client, keys: string[]) =>
    transformValues(await dc.getMultiCas(...keys), ([value]) => value);

  async function assertLargeRequestsWork(client: Client, expected: Pairs): Promise<void> {
    const keys = Object.keys(expected);
    await client.setMulti(expected);
    expect(await getMulti(client, keys)).toEqual(expected);
    expect(await getMultiWithMetadata(client, keys)).toEqual(expected);
    expect(await getMultiCas(client, keys)).toEqual(expected);
    await client.deleteMulti(keys);
    expect(await client.getMulti(keys)).toBeEmpty();
  }

  async function assertConnectionStillWorks(client: Client): Promise<void> {
    const value = "v".repeat(100_000);
    await client.set("after-large-request", value);
    for (let i = 0; i < 10; i++) {
      expect(bytes(await client.get("after-large-request"))).toBe(value);
    }
  }

  const reads = [
    ["get_multi", getMulti],
    ["get_multi_with_metadata", getMultiWithMetadata],
    ["get_multi_cas", getMultiCas],
  ] as const;
  for (const [name, read] of reads) {
    it(`returns every value from ${name}`, async () => {
      await withClient(async (dc) => {
        const expected = keysAndValues(8_000, 1_000);
        await dc.setMulti(expected);
        expect(await read(dc, Object.keys(expected))).toEqual(expected);
        await assertConnectionStillWorks(dc);
      });
    });
  }

  const requests = [
    ["request fits the send buffer", 1_500, 1_000],
    ["keys are sent in chunks", INTERLEAVE_THRESHOLD + 2_000, 200],
  ] as const;
  for (const [name, count, valueBytes] of requests) {
    it(`returns every value from get_multi_cas when the ${name}`, async () => {
      await withClient(async (dc) => {
        const expected = keysAndValues(count, valueBytes);
        await dc.setMulti(expected);
        expect(await getMultiCas(dc, Object.keys(expected))).toEqual(expected);
      });
    });
  }

  it("deletes every key with delete_multi, missing or not", async () => {
    await withClient(async (dc) => {
      const expected = keysAndValues(10_000, 10);
      const keys = Object.keys(expected);
      await dc.setMulti(Object.fromEntries(Object.entries(expected).slice(0, 5_000)));
      await dc.deleteMulti(keys);
      expect(await dc.getMulti(keys)).toBeEmpty();
      await assertConnectionStillWorks(dc);
    });
  });

  it("works over TCP with a small send buffer", async () => {
    await withClient(async (dc) => {
      await assertLargeRequestsWork(dc, keysAndValues(8_000, 1_000));
      await assertConnectionStillWorks(dc);
    }, smallBuffers);
  });

  it("sends large values and small ones together over TCP with a small send buffer", async () => {
    await withClient(async (dc) => {
      const large = LARGE_VALUE_BYTES;
      const big = Object.entries(keysAndValues(20, large * 3)).map(([k, v]) => [`big-${k}`, v]);
      const expected = { ...keysAndValues(60, 100), ...Object.fromEntries(big) } as Pairs;
      await assertLargeRequestsWork(dc, expected);
      await dc.quiet(async () => {
        for (const [key, value] of Object.entries(expected)) await dc.set(key, value);
      });
      expect(await getMulti(dc, Object.keys(expected))).toEqual(expected);
      const utf8 = "é".repeat(large);
      await dc.set("big-utf8", utf8);
      expect(await dc.get("big-utf8")).toEqual(new TextEncoder().encode(utf8));
      await assertConnectionStillWorks(dc);
    }, smallBuffers);
  });

  it("doesn't keep a large value's String after set returns", async () => {
    await withClient(async (dc) => {
      const value = new TextEncoder().encode("v".repeat(LARGE_VALUE_BYTES * 2));
      await dc.quiet(async () => {
        await dc.set("large-value-key", value);
        value.fill(0);
      });
      expect(bytes(await dc.get("large-value-key"))).toBe("v".repeat(LARGE_VALUE_BYTES * 2));
    });
  });

  // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
  it.skip("works over TLS with a small send buffer", () => {});

  describe("from a server that sends but never reads the request", () => {
    const neverReadingServer = (chunk: Buffer, pause: number | null) => async (sock: Socket) => {
      const request = await gets(sock);
      sock.pause();
      sock.write(versionReply(request));
      const closed = new Promise((resolve) => sock.once("close", resolve));
      while (!sock.destroyed) {
        if (!sock.write(chunk)) await Promise.race([once(sock, "drain"), closed]);
        if (pause !== null) await sleep(pause * 1000);
      }
    };

    async function assertFailsEarly(
      chunk: Buffer,
      { pause = null, socketTimeout = 5, limit = 4 }: Partial<Record<string, number | null>>,
      call: (dc: Client) => Promise<unknown>,
    ): Promise<void> {
      await memcachedMock(neverReadingServer(chunk, pause), async (port) => {
        const options = { socketTimeout, socketMaxFailures: 1 };
        await withClosedClient(`127.0.0.1:${port}`, options, async (dc) => {
          const started = performance.now();

          await expect(call(dc)).rejects.toThrow(DalliError);
          expect(performance.now() - started).toBeLessThan(limit! * 1000);
        });
      });
    }

    const unasked = miss({ opcode: OP.GETKQ, opaque: 0xffffffff } as MockRequest);

    for (const pause of [0.01, null]) {
      it(`fails after socket_timeout without sending, as a blocking write does (pause ${rbInspect(pause)})`, async () => {
        await assertFailsEarly(unasked, { pause, socketTimeout: 0.5, limit: 5 }, (dc) =>
          dc.getMulti(Object.keys(keysAndValues(5_000, 1))),
        );
      });
    }

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `HeldReplies` checks reply lines; memjs does its own framing.
    it.skip("fails on bytes that are no reply", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — memjs matches a reply to its request by opaque and drops the others.
    it.skip("fails on more replies than it was sent requests", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — memjs matches a reply to its request by opaque and drops the others.
    it.skip("fails on more replies than requests while a large value is sent", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `HeldReplies` checks a reply's declared size as it arrives; memjs buffers the whole reply and has no size limit.
    it.skip("fails on a value larger than max_response_bytes", () => {});
  });
});
