import { Redis } from "@blazetrails/redis";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe } from "vitest";
import { Redis as RedisAdapter } from "../../../lib/adapters/redis.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

describe.runIf(ENV["REDIS_URL"])("RedisTest", () => {
  let client: Redis;
  let adapter: RedisAdapter;

  beforeEach(async () => {
    client = new Redis({ url: ENV["REDIS_URL"] });
    await client.flushdb();
    adapter = new RedisAdapter(client);
  });

  afterEach(() => client.close());

  sharedAdapterTests(() => adapter);
});
