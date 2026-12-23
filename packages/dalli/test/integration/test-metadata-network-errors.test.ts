import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import type { Client } from "../../lib/client.js";
import { NetworkError, RetryableNetworkError } from "../../lib/dalli.js";
import type { Base } from "../../lib/protocol/base.js";
import { singleServerClient, twoServerClient } from "../helper.js";

describe("Bulk metadata reads with network errors", () => {
  const metadataClient = (serverCount = 1) =>
    (serverCount === 1 ? singleServerClient : twoServerClient)({ namespace: "app" });

  async function withMetadataFaults(
    server: Base,
    errors: (new (message: string) => NetworkError)[],
    block: (attempts: string[][]) => Promise<void>,
  ) {
    const original = server.request.bind(server);
    const attempts: string[][] = [];
    server.request = async (operation: string, ...args: unknown[]) => {
      if (operation === "readMultiWithMetadataReq") {
        attempts.push([...(args[0] as string[])]);
        const error = errors[attempts.length - 1];
        if (error) throw new error("injected network failure");
      }

      return await original(operation, ...args);
    };
    try {
      await block(attempts);
    } finally {
      server.request = original;
    }
  }

  it("retries a single-server metadata read without applying the namespace twice", async () => {
    const client = metadataClient();
    await client.flush();
    await client.set("key", "value");
    const expected = await client.getMultiWithMetadata(["key", "absent"]);
    const server = client["ring"]().servers[0];

    await withMetadataFaults(server, [RetryableNetworkError], async (attempts) => {
      expect(await client.getMultiWithMetadata(["key", "absent"])).toEqual(expected);
      expect(attempts).toEqual([
        ["app:key", "app:absent"],
        ["app:key", "app:absent"],
      ]);
    });

    expect(await client.get("key")).toBe("value");
  });

  it("raises a terminal network error from a single-server metadata read", async () => {
    const client = metadataClient();
    await client.set("key", "value");
    const server = client["ring"]().servers[0];

    await withMetadataFaults(server, [NetworkError], async (attempts) => {
      await expect(client.getMultiWithMetadata("key")).rejects.toThrow(NetworkError);
      expect(attempts.length).toBe(1);
    });
  });

  it("raises when a single-server metadata retry becomes a terminal failure", async () => {
    const client = metadataClient();
    const server = client["ring"]().servers[0];

    await withMetadataFaults(server, [RetryableNetworkError, NetworkError], async (attempts) => {
      await expect(client.getMultiWithMetadata("key")).rejects.toThrow(NetworkError);
      expect(attempts).toEqual([["app:key"], ["app:key"]]);
    });
  });

  async function seedMetadataServers(client: Client): Promise<[string[], Base]> {
    await client.flush();
    const keys = Array.from({ length: 40 }, (_, i) => `key${i}`);
    for (const key of keys) await client.set(key, `value-${key}`);
    const groups = await client["ring"]().keysGroupedByServer(keys.map((key) => `app:${key}`));

    expect(groups.size).toBe(2);
    return [keys, [...groups.keys()].at(-1)!];
  }

  it("retries a multi-server metadata read and returns all servers results", async () => {
    const client = metadataClient(2);
    const [keys, second] = await seedMetadataServers(client);
    const expected = await client.getMultiWithMetadata(keys);

    await withMetadataFaults(second, [RetryableNetworkError], async (attempts) => {
      expect(await client.getMultiWithMetadata(keys)).toEqual(expected);
      expect(attempts.length).toBe(2);
      expect(attempts.at(-1)).toEqual(attempts[0]);
    });

    expect(await client.get(keys[0])).toBe(`value-${keys[0]}`);
  });

  it("raises instead of returning partial metadata when a later server fails", async () => {
    const client = metadataClient(2);
    const [keys, second] = await seedMetadataServers(client);

    await withMetadataFaults(second, [NetworkError], async (attempts) => {
      await expect(client.getMultiWithMetadata(keys)).rejects.toThrow(NetworkError);
      expect(attempts.length).toBe(1);
    });

    expect(await client.get(keys[0])).toBe(`value-${keys[0]}`);
  });

  it("does not yield partial metadata to the block when a later server fails", async () => {
    const client = metadataClient(2);
    const [keys, second] = await seedMetadataServers(client);
    const yielded: unknown[] = [];

    await withMetadataFaults(second, [NetworkError], async () => {
      await expect(
        client.getMultiWithMetadata(keys, (key, value) => yielded.push([key, value])),
      ).rejects.toThrow(NetworkError);
    });

    expect(yielded).toBeEmpty();
  });

  it("propagates terminal failures through the CacheResult adapter", async () => {
    const client = metadataClient();
    const server = client["ring"]().servers[0];

    await withMetadataFaults(server, [NetworkError], async () => {
      await expect(client.getMultiWithMetadataResult("key")).rejects.toThrow(NetworkError);
    });
  });
});
