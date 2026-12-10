import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "@blazetrails/dalli";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { getEnv } from "../../../lib/environment.js";
import { MemCacheStore } from "../../../lib/cache/mem-cache-store.js";

type Server = { write(request: Uint8Array): void; error(err: Error): void };
type Ring = { servers: { isAlive(): boolean; server: Server }[] };

const MEMCACHE_SERVERS = getEnv("MEMCACHE_SERVERS") ?? "localhost:11211";

function client(cache: MemCacheStore): Client {
  return (cache as unknown as { _data: Client })._data;
}

function ring(cache: MemCacheStore): Ring {
  return (client(cache) as unknown as { ring(): Ring }).ring();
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

    const serv = ring(cache).servers[0].server;
    const write = serv.write;
    let dropped = false;
    vi.spyOn(serv, "write").mockImplementation(function (
      this: Server,
      ...args: Parameters<Server["write"]>
    ) {
      if (!dropped) {
        dropped = true;
        this.error(new Error("ECONNRESET"));
        return;
      }
      return write.apply(this, args);
    });

    expect(await cache.readMulti("a", "b")).toEqual(
      new Map([
        ["a", "1"],
        ["b", "2"],
      ]),
    );
    expect(dropped).toBe(true);
    client(cache).close();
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
    vi.spyOn(server.server, "write").mockImplementation(function (this: Server) {
      writes++;
      this.error(new Error("ECONNRESET"));
    });

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    expect(server.isAlive()).toBe(false);

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    client(cache).close();
  });
});
