import { describe, expect, it } from "vitest";
import { Client } from "../../lib/client.js";
import { DeadlineExceededError } from "../../lib/dalli.js";
import type { ConnectionManager } from "../../lib/protocol/connection-manager.js";
import { twoServerClient, withClosedClient } from "../helper.js";
import { OP, fakeMemcached } from "../utils/memcached-mock.js";

const silentServer = (options = {}) => fakeMemcached(() => {}, options);
const twoSilentServers = async () =>
  `${(await silentServer()).address},${(await silentServer()).address}`;

describe("Dalli::Client#with_deadline", () => {
  async function deadlineExceeded(limit: number, dc: Client, secs: number, block: () => unknown) {
    const started = performance.now();
    await expect(dc.withDeadline(secs, block)).rejects.toThrow(DeadlineExceededError);
    expect((performance.now() - started) / 1000).toBeLessThan(limit);
  }

  const connectionManager = (client: Client, index = 0): ConnectionManager =>
    client["ring"]().servers[index]["_connectionManager"];

  const connectionManagerFor = async (client: Client, key: string): Promise<ConnectionManager> =>
    (await client["ring"]().serverForKey(key))["_connectionManager"];

  const twentyKeys = Array.from({ length: 20 }, (_, i) => `key${i}`);

  describe("against a server that never answers", () => {
    it("raises DeadlineExceededError without retrying or counting a failure", async () => {
      const server = await silentServer();
      const options = { socketTimeout: 2, socketFailureDelay: 0 };
      await withClosedClient(server.address, options, async (client) => {
        await deadlineExceeded(1, client, 0.2, () => client.get("key"));
        expect(server.stats.opcodes.filter((op) => op === OP.GET).length).toBe(1);
        const manager = connectionManager(client);
        expect(manager["_failCount"]).toBe(0);
        expect(manager["_downAt"]).toBeNull();
        expect(manager.isConnected()).toBeFalsy();
      });
    });

    it("bounds get_multi across servers", async () => {
      await withClosedClient(await twoSilentServers(), { socketTimeout: 2 }, async (client) => {
        await deadlineExceeded(1, client, 0.2, () => client.getMulti(twentyKeys));
        for (const i of [0, 1]) expect(connectionManager(client, i)["_failCount"]).toBe(0);
      });
    });

    it("bounds set_multi across servers", async () => {
      const pairs = Object.fromEntries(twentyKeys.map((k) => [k, "v"]));
      await withClosedClient(await twoSilentServers(), { socketTimeout: 2 }, async (client) => {
        await deadlineExceeded(1, client, 0.2, () => client.setMulti(pairs));
      });
    });
  });

  it("bounds a large request the server stops reading", async () => {
    const server = await silentServer({ stopReading: true });
    const keys = Array.from({ length: 50_000 }, (_, i) => String(i).padStart(200, "0"));
    await withClosedClient(server.address, { socketTimeout: 5, sndbuf: 16_384 }, async (client) => {
      await deadlineExceeded(2, client, 0.3, () => client.getMulti(keys));
      const manager = connectionManager(client);
      expect(manager["_failCount"]).toBe(0);
      expect(manager["_downAt"]).toBeNull();
    });
  });

  it("bounds a connect that gets no answer to its version check", async () => {
    const server = await silentServer({ answerVersion: false });
    await withClosedClient(server.address, { socketTimeout: 2 }, async (client) => {
      await deadlineExceeded(1, client, 0.2, () => client.get("key"));
      expect(connectionManager(client)["_failCount"]).toBe(0);
    });
  });

  describe("against memcached", () => {
    it("runs calls that finish in time as usual", async () => {
      const dc = twoServerClient();
      const result = await dc.withDeadline(5, async () => {
        await dc.set("deadline_key", "value");
        return await dc.getMulti("deadline_key", "missing");
      });
      expect(result).toEqual(new Map([["deadline_key", "value"]]));
    });

    it("raises before sending once the deadline has passed, keeping the connection", async () => {
      const dc = twoServerClient();
      await dc.set("deadline_key", "value");
      const manager = await connectionManagerFor(dc, "deadline_key");
      await expect(dc.withDeadline(0, () => dc.get("deadline_key"))).rejects.toThrow(
        DeadlineExceededError,
      );
      expect(manager.isConnected()).toBeTruthy();
      expect(await dc.get("deadline_key")).toBe("value");
    });

    it("restores the socket's timeout after a request it cut short", async () => {
      const dc = twoServerClient({ socketTimeout: 1 });
      await dc.get("deadline_key");
      await dc.withDeadline(0.5, () => dc.get("deadline_key"));
      const manager = await connectionManagerFor(dc, "deadline_key");
      expect(manager["_requestTimeout"] ?? manager.socketTimeout).toBe(1);
    });
  });
});
