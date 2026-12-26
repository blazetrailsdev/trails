import type { Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionManager, type Client, type MemjsServer } from "@blazetrails/dalli";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { getEnv } from "../../../lib/environment.js";
import { MemCacheStore } from "../../../lib/cache/mem-cache-store.js";

type Server = MemjsServer & { _socket: Socket };
type Ring = { servers: { isAlive(): Promise<boolean> }[] };

const MEMCACHE_SERVERS = getEnv("MEMCACHE_SERVERS") ?? "localhost:11211";

function client(cache: MemCacheStore): Client {
  return (cache as unknown as { _data: Client })._data;
}

function ring(cache: MemCacheStore): Ring {
  return (client(cache) as unknown as { ring(): Ring }).ring();
}

function onEachSocket(write: (this: Server, original: () => boolean) => boolean) {
  const open = ConnectionManager.prototype.memcachedSocket;
  vi.spyOn(ConnectionManager.prototype, "memcachedSocket").mockImplementation(async function (
    this: ConnectionManager,
  ) {
    const sock = (await open.call(this)) as Server;
    const socket = sock._socket;
    const original = socket.write.bind(socket) as (...args: unknown[]) => boolean;
    socket.write = (...args: unknown[]) => write.call(sock, () => original(...args));
    return sock;
  });
}

describe("MemCacheStore read_multi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("retries a pipelined read after the connection drops", async () => {
    const cache = new MemCacheStore(MEMCACHE_SERVERS, {
      namespace: SecureRandom.hex(8),
      pool: false,
    });
    await cache.write("a", "1");
    await cache.write("b", "2");
    await client(cache).close();

    let dropped = false;
    onEachSocket(function (original) {
      if (!dropped) {
        dropped = true;
        this.error(new Error("ECONNRESET"));
        return false;
      }
      return original();
    });

    expect(await cache.readMulti("a", "b")).toEqual(
      new Map([
        ["a", "1"],
        ["b", "2"],
      ]),
    );
    expect(dropped).toBe(true);
    await client(cache).close();
  });

  it("marks a dead server down and skips it on the next read under failover", async () => {
    const cache = new MemCacheStore(MEMCACHE_SERVERS, {
      namespace: SecureRandom.hex(8),
      pool: false,
      failover: true,
      socketMaxFailures: 1,
    });
    const [server] = ring(cache).servers;
    let writes = 0;
    onEachSocket(function () {
      writes++;
      this.error(new Error("ECONNRESET"));
      return false;
    });

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    expect(await server.isAlive()).toBe(false);

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    await client(cache).close();
  });
});
