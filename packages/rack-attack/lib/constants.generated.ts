import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./attack.js";
import * as m1 from "./attack/allow2ban.js";
import * as m2 from "./attack/base-proxy.js";
import * as m3 from "./attack/blocklist.js";
import * as m4 from "./attack/cache.js";
import * as m5 from "./attack/check.js";
import * as m6 from "./attack/configuration.js";
import * as m7 from "./attack/fail2ban.js";
import * as m8 from "./attack/path-normalizer.js";
import * as m9 from "./attack/request.js";
import * as m10 from "./attack/safelist.js";
import * as m11 from "./attack/store-proxy/dalli-proxy.js";
import * as m12 from "./attack/store-proxy/mem-cache-store-proxy.js";
import * as m13 from "./attack/store-proxy/redis-cache-store-proxy.js";
import * as m14 from "./attack/store-proxy/redis-proxy.js";
import * as m15 from "./attack/store-proxy/redis-store-proxy.js";
import * as m16 from "./attack/throttle.js";
import * as m17 from "./attack/track.js";

defineConstants([
  [() => m0, "Attack", "Rack::Attack"],
  [() => m1, "Allow2Ban", "Rack::Attack::Allow2Ban"],
  [() => m2, "BaseProxy", "Rack::Attack::BaseProxy"],
  [() => m3, "Blocklist", "Rack::Attack::Blocklist"],
  [() => m4, "Cache", "Rack::Attack::Cache"],
  [() => m5, "Check", "Rack::Attack::Check"],
  [() => m6, "Configuration", "Rack::Attack::Configuration"],
  [() => m0, "Error", "Rack::Attack::Error"],
  [() => m7, "Fail2Ban", "Rack::Attack::Fail2Ban"],
  [() => m8, "FallbackPathNormalizer", "Rack::Attack::FallbackPathNormalizer"],
  [() => m0, "IncompatibleStoreError", "Rack::Attack::IncompatibleStoreError"],
  [() => m0, "MisconfiguredStoreError", "Rack::Attack::MisconfiguredStoreError"],
  [() => m0, "MissingStoreError", "Rack::Attack::MissingStoreError"],
  [() => m9, "Request", "Rack::Attack::Request"],
  [() => m10, "Safelist", "Rack::Attack::Safelist"],
  [() => m11, "DalliProxy", "Rack::Attack::StoreProxy::DalliProxy"],
  [() => m12, "MemCacheStoreProxy", "Rack::Attack::StoreProxy::MemCacheStoreProxy"],
  [() => m13, "RedisCacheStoreProxy", "Rack::Attack::StoreProxy::RedisCacheStoreProxy"],
  [() => m14, "RedisProxy", "Rack::Attack::StoreProxy::RedisProxy"],
  [() => m15, "RedisStoreProxy", "Rack::Attack::StoreProxy::RedisStoreProxy"],
  [() => m16, "Throttle", "Rack::Attack::Throttle"],
  [() => m17, "Track", "Rack::Attack::Track"],
]);
