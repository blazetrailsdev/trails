import "../../spec-helper.js";
import { itWorksForCacheBackedFeatures } from "../../support/cache-store-helper.js";
import { MemoryStore } from "@blazetrails/activesupport";
import { afterEach, beforeEach, describe } from "vitest";

import { Attack } from "../../../lib/index.js";

describe("ActiveSupport::Cache::MemoryStore as a cache backend", () => {
  beforeEach(async () => {
    await (await Attack.cache()).setStore(new MemoryStore());
  });

  afterEach(async () => {
    await ((await Attack.cache()).store as unknown as MemoryStore).clear();
  });

  itWorksForCacheBackedFeatures({
    fetchFromStore: async (key) =>
      await ((await Attack.cache()).store as unknown as MemoryStore).fetch(key),
  });
});
