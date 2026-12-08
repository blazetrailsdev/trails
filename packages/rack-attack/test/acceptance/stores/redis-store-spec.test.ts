import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { describe } from "vitest";

// PERMANENT-SKIP: the redis-store gem (`Redis::Store`) has no npm counterpart and is not ported.
describe.skip("Redis::Store as a cache backend", () => {
  itWorksForCacheBackedFeatures({ fetchFromStore: () => null });
});
