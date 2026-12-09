import { ZeroDivisionError } from "@blazetrails/ruby-compat";
import { describe, expect, it, vi } from "vitest";

import { Attack, BaseProxy, Cache, IncompatibleStoreError } from "../lib/index.js";
import "./spec-helper.js";

describe("Rack::Attack::Cache", () => {
  it("reset! with no store raises IncompatibleStoreError naming NilClass", async () => {
    await (await Attack.cache()).setStore(null);

    await expect(Attack.resetBang()).rejects.toThrow(IncompatibleStoreError);
    await expect(Attack.resetBang()).rejects.toThrow(
      "Configured store NilClass doesn't respond to #delete_matched method",
    );
  });

  it("retries Cache.new after a failed first read", async () => {
    const lookup = vi.spyOn(BaseProxy, "lookup").mockRejectedValueOnce(new Error("boom"));

    await expect(Attack.cache()).rejects.toThrow("boom");
    lookup.mockRestore();

    expect(await Attack.cache()).toBeInstanceOf(Cache);
  });

  it("count with a zero period raises ZeroDivisionError", async () => {
    await expect((await Attack.cache()).count("key", 0)).rejects.toThrow(ZeroDivisionError);
  });

  it("builds one cache for concurrent first readers", async () => {
    const [first, second] = await Promise.all([Attack.cache(), Attack.cache()]);

    expect(first).toBe(second);
  });
});
