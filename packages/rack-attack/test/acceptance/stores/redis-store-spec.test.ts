import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { describe } from "vitest";

// PERMANENT-SKIP: packages/rack-attack/CLAUDE.md, "redis-store is not ported (`Redis::Store`)".
describe.skip("Redis::Store as a cache backend", () => {
  itWorksForCacheBackedFeatures({ fetchFromStore: () => null });
});
