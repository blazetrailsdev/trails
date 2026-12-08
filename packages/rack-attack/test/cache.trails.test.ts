import { describe, expect, it } from "vitest";

import { Attack, IncompatibleStoreError } from "../lib/index.js";
import "./spec-helper.js";

describe("Rack::Attack::Cache", () => {
  it("reset! with no store raises IncompatibleStoreError naming NilClass", async () => {
    await (await Attack.cache()).setStore(null);

    await expect(Attack.resetBang()).rejects.toThrow(IncompatibleStoreError);
    await expect(Attack.resetBang()).rejects.toThrow(
      "Configured store NilClass doesn't respond to #delete_matched method",
    );
  });

  it("builds one cache for concurrent first readers", async () => {
    const [first, second] = await Promise.all([Attack.cache(), Attack.cache()]);

    expect(first).toBe(second);
  });
});
