import { ConnectionPool } from "@blazetrails/connection-pool";
import { Redis } from "@blazetrails/redis";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RedisCache } from "../../../lib/adapters/redis-cache.js";
import { Flipper } from "../../../lib/flipper.js";

describe.runIf(ENV["REDIS_URL"])("Flipper::Adapters::RedisCache", () => {
  let pool: ConnectionPool<Redis>;

  beforeEach(async () => {
    pool = new ConnectionPool({ size: 1, timeout: 1 }, () => new Redis({ url: ENV["REDIS_URL"] }));
    await pool.with((conn) => conn.flushdb());
  });

  afterEach(() => pool.shutdown((conn) => conn.close()));

  it("reads cached non-ASCII names back through a connection pool", async () => {
    const memory = new Flipper.Adapters.Memory();
    await Flipper.new(memory).enableActor("café", new Flipper.Actor("新機能"));
    const read = async () => {
      const flipper = Flipper.new(new RedisCache(memory, pool));
      const keys = [...(await flipper.features())].map((feature) => feature.key);
      return [keys, [...(await flipper.get("café").actorsValue())]];
    };

    expect(await read()).toEqual([["café"], ["新機能"]]);
    expect(await read()).toEqual([["café"], ["新機能"]]);
  });
});
