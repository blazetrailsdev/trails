import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Client, type ClientOptions } from "../../lib/client.js";
import { NetworkError, RetryableNetworkError, RingError } from "../../lib/dalli.js";
import type { Base } from "../../lib/protocol/base.js";
import "../helper.js";
import { memcachedKill, start } from "../utils/memcached-manager.js";

const keys = Array.from({ length: 40 }, (_, i) => `lost-server-key-${i}`);
const toH = (hashKeys: string[], value: (key: string) => string) =>
  Object.fromEntries(hashKeys.map((k) => [k, value(k)]));

const operations: Record<string, (client: Client) => Promise<unknown>> = {
  get_multi: (client) => client.getMulti(keys),
  get_multi_cas: (client) => client.getMultiCas(keys),
  get_multi_with_metadata: (client) => client.getMultiWithMetadata(keys),
  get_multi_with_metadata_result: (client) => client.getMultiWithMetadataResult(keys),
  set_multi: (client) => client.setMulti(toH(keys, () => "new")),
  delete_multi: (client) => client.deleteMulti(keys),
};
const writes = ["set_multi", "delete_multi"];

describe("Multi-key operations when a server stops while connected", () => {
  async function withServers(
    count: number,
    options: ClientOptions,
    block: (client: Client, ports: number[]) => Promise<void>,
  ): Promise<void> {
    const ports = [30_933, 30_934].slice(0, count);
    for (const port of ports) await start(port);
    const client = new Client(
      ports.map((port) => `localhost:${port}`),
      { failover: false, socketTimeout: 0.2, socketFailureDelay: 0.01, ...options },
    );
    try {
      await client.flush();
      for (const key of keys) await client.set(key, `value-${key}`);
      await block(client, ports);
    } finally {
      await client.close();
      for (const port of ports) await memcachedKill(port);
    }
  }

  async function stopLaterServer(client: Client): Promise<[Base, string[]]> {
    const groups = await client["ring"]().keysGroupedByServer(keys);

    expect(groups.size).toBe(2);

    const [lost, lostKeys] = [...groups].at(-1)! as [Base, string[]];

    expect(lost.isConnected()).toBeTruthy();
    await memcachedKill(lost.port!);
    return [lost, lostKeys];
  }

  const without = (lostKeys: string[]) => keys.filter((key) => !lostKeys.includes(key));

  for (const [name, operation] of Object.entries(operations)) {
    it(`${name} raises when its only server stops while connected`, async () => {
      await withServers(1, {}, async (client, ports) => {
        await memcachedKill(ports[0]);

        expect(client["ring"]().servers[0].isConnected()).toBeTruthy();
        await expect(operation(client)).rejects.toThrow(NetworkError);
      });
    });

    it(`${name} raises when one of its servers stops while connected`, async () => {
      await withServers(2, {}, async (client) => {
        await stopLaterServer(client);

        await expect(operation(client)).rejects.toThrow(NetworkError);
      });
    });

    const write = writes.includes(name);

    it(`${name} ${write ? "raises RingError" : "leaves the keys out"} with failover when its only server stops`, async () => {
      await withServers(1, { failover: true }, async (client, ports) => {
        await memcachedKill(ports[0]);

        const assertRaises = () => expect(operation(client)).rejects.toThrow(RingError);
        await (write ? assertRaises() : operation(client));
      });
    });

    it(`${name} moves the stopped server's keys elsewhere with failover`, async () => {
      await withServers(2, { failover: true }, async (client) => {
        await stopLaterServer(client);

        await operation(client);
      });
    });

    it(`${name} ${write ? "raises RingError for" : "skips"} a server that was down before it started`, async () => {
      await withServers(2, {}, async (client) => {
        await stopLaterServer(client);
        await client.close();

        const assertRaises = () => expect(operation(client)).rejects.toThrow(RingError);
        await (write ? assertRaises() : operation(client));
      });
    });
  }

  it("set_multi writes the keys that have a server before raising RingError", async () => {
    await withServers(2, {}, async (client) => {
      const [, lostKeys] = await stopLaterServer(client);
      await client.close();

      let error: unknown = null;
      await expect(
        operations.set_multi(client).catch((e: unknown) => Promise.reject((error = e))),
      ).rejects.toThrow(RingError);
      expect((error as Error).message).toBe(
        `No server available for ${lostKeys.length} keys, which were not written`,
      );
      expect(Object.fromEntries((await client.getMulti(keys))!)).toEqual(
        toH(without(lostKeys), () => "new"),
      );
    });
  });

  it("delete_multi deletes the keys that have a server before raising RingError", async () => {
    await withServers(2, {}, async (client) => {
      const [, lostKeys] = await stopLaterServer(client);
      await client.close();

      let error: unknown = null;
      await expect(
        client.deleteMulti(keys).catch((e: unknown) => Promise.reject((error = e))),
      ).rejects.toThrow(RingError);
      expect((error as Error).message).toBe(
        `No server available for ${lostKeys.length} keys, which were not deleted`,
      );
      expect(await client.getMulti(keys)).toBeEmpty();
    });
  });

  it("reads the surviving server and misses the moved keys with failover", async () => {
    await withServers(2, { failover: true }, async (client) => {
      const [, lostKeys] = await stopLaterServer(client);
      const expected = toH(without(lostKeys), (k) => `value-${k}`);

      expect(Object.fromEntries((await client.getMulti(keys))!)).toEqual(expected);
    });
  });

  it("writes the moved keys to the surviving server with failover", async () => {
    await withServers(2, { failover: true }, async (client) => {
      await stopLaterServer(client);
      await client.setMulti(toH(keys, () => "new"));

      expect(Object.fromEntries((await client.getMulti(keys))!)).toEqual(toH(keys, () => "new"));
    });
  });

  it("does not yield a partial batch from get_multi_with_metadata", async () => {
    await withServers(2, {}, async (client) => {
      await stopLaterServer(client);
      const yielded: unknown[] = [];

      await expect(
        client.getMultiWithMetadata(keys, (key, metadata) => yielded.push([key, metadata])),
      ).rejects.toThrow(NetworkError);

      expect(yielded).toBeEmpty();
    });
  });

  it("still retries a transient error when another server was down from the start", async () => {
    await withServers(2, {}, async (client) => {
      const [lost, lostKeys] = await stopLaterServer(client);
      await client.close();
      const survivor = client["ring"]().servers.find((server: Base) => server.port !== lost.port)!;
      const original = survivor.request.bind(survivor);
      let failed = false;
      survivor.request = async (op: string, ...args: unknown[]) => {
        if (!failed) {
          failed = true;
          throw new RetryableNetworkError("injected network failure");
        }
        return await original(op, ...args);
      };

      const results = (await client.getMultiWithMetadata(keys))!;
      expect([...results.keys()].sort()).toEqual(without(lostKeys).sort());
      expect(failed).toBeTruthy();
    });
  });

  it("reads from a restarted server once it is back", async () => {
    await withServers(1, {}, async (client, ports) => {
      await memcachedKill(ports[0]);

      await expect(client.getMulti(keys)).rejects.toThrow(NetworkError);

      await start(ports[0]);
      await client.close();
      await client.set("after-restart", "value");

      expect(await client.getMulti("after-restart", "missing")).toEqual(
        new Map([["after-restart", "value"]]),
      );
    });
  });
});
