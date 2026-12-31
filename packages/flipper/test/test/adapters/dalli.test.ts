import { Client, Dalli } from "@blazetrails/dalli";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe } from "vitest";
import { Dalli as DalliAdapter } from "../../../lib/adapters/dalli.js";
import { Flipper } from "../../../lib/flipper.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

describe.runIf(ENV["MEMCACHED_URL"])("DalliTest", () => {
  let cache: Client;
  let adapter: DalliAdapter;

  beforeEach(async () => {
    const url = ENV["MEMCACHED_URL"];
    cache = new Client(url, { protocol: "meta" });
    Dalli.setLogger(new Logger(null));
    await cache.flush();
    const memoryAdapter = new Flipper.Adapters.Memory();
    adapter = new DalliAdapter(memoryAdapter, cache);
  });

  afterEach(async () => {
    await cache.flush();
    await cache.close();
  });

  sharedAdapterTests(() => adapter);
});
