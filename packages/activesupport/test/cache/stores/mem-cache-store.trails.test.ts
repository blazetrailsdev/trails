import { afterEach, describe, expect, it, vi } from "vitest";
import * as memjs from "memjs";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { getEnv } from "../../../lib/environment.js";
import { MemCacheStore } from "../../../lib/cache/mem-cache-store.js";

type Server = { write(request: Uint8Array): void; error(err: Error): void };
const { Server } = memjs as unknown as { Server: { prototype: Server } };

const MEMCACHE_SERVERS = getEnv("MEMCACHE_SERVERS") ?? "localhost:11211";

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

    const write = Server.prototype.write;
    let dropped = false;
    vi.spyOn(Server.prototype, "write").mockImplementation(function (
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
    (cache as unknown as { _data: memjs.Client })._data.close();
  });

  it("marks a dead server down and skips it on the next read under failover", async () => {
    const cache = new MemCacheStore(MEMCACHE_SERVERS, {
      namespace: SecureRandom.hex(8),
      pool: false,
      failover: true,
      retries: 1,
    });
    let writes = 0;
    vi.spyOn(Server.prototype, "write").mockImplementation(function (this: Server) {
      writes++;
      this.error(new Error("ECONNRESET"));
    });

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    const client = (cache as unknown as { _data: memjs.Client })._data;
    expect((client.servers[0] as unknown as { wakeupAt?: number }).wakeupAt).toBeGreaterThan(
      Date.now(),
    );

    expect(await cache.readMulti("a", "b")).toEqual(new Map());
    expect(writes).toBe(1);
    client.close();
  });
});
