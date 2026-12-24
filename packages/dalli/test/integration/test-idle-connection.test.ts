import { describe, expect, it, vi } from "vitest";
import type { Client, ClientOptions } from "../../lib/client.js";
import { bytes, withClosedClient } from "../helper.js";
import { memcached } from "../utils/memcached-manager.js";

describe("A connection the server closed while it was idle", () => {
  const port = 31_778;

  async function withIdleTimeoutServer(
    clientOptions: ClientOptions,
    block: (client: Client) => Promise<void>,
  ): Promise<void> {
    const options = { socketFailureDelay: 0.01, ...clientOptions };
    const run = (client: Client) => client.flush().then(() => block(client));
    await memcached(port, () => withClosedClient(`localhost:${port}`, options, run), 1);
  }

  async function waitForServerClose(client: Client): Promise<void> {
    const sock = client["ring"]().servers[0]["_connectionManager"].sock as { _socket?: unknown };
    await vi.waitUntil(() => sock._socket === undefined, { timeout: 15_000, interval: 200 });
  }

  it("reconnects before a request that is not safe to send twice", async () => {
    await withIdleTimeoutServer({}, async (client) => {
      await client.set("counter", "0", 0, { raw: true });
      await waitForServerClose(client);
      expect(await client.incr("counter", 1)).toBe(1);
      await waitForServerClose(client);
      expect(await client.add("new-key", "value")).toBeTruthy();
      expect(await client.get("new-key")).toBe("value");
    });
  });

  it("reconnects without counting a failure toward socket_max_failures", async () => {
    await withIdleTimeoutServer({ socketMaxFailures: 1 }, async (client) => {
      await client.set("key", "value", 0, { raw: true });
      await waitForServerClose(client);
      expect(bytes(await client.get("key", { raw: true }))).toBe("value");
      await waitForServerClose(client);
      expect(await client.append("key", "-more")).toBeTruthy();
      expect(bytes(await client.get("key", { raw: true }))).toBe("value-more");
    });
  });
});
