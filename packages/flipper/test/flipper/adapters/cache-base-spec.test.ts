import { describe, expect, it } from "vitest";
import { CacheBase } from "../../../lib/adapters/cache-base.js";
import { ReadOnly } from "../../../lib/adapters/read-only.js";
import { Flipper } from "../../../lib/flipper.js";

describe("Flipper::Adapters::CacheBase", () => {
  describe("#read_only?", () => {
    it("preserves the read-only status of the underlying adapter", () => {
      const adapter = new ReadOnly(new Flipper.Adapters.Memory());
      const cached = new CacheBase(adapter, {});

      expect(Flipper.new(cached).isReadOnly()).toBe(true);
    });

    it("keeps writable adapters writable", () => {
      const cached = new CacheBase(new Flipper.Adapters.Memory(), {});

      expect(Flipper.new(cached).isReadOnly()).toBe(false);
    });
  });
});
