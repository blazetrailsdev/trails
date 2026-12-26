import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Base, OrmAdapter } from "../lib/index.js";

describe("OrmAdapter", () => {
  describe("when a new adapter is created (by inheriting form OrmAdapter::Base)", () => {
    let adapter: typeof Base;

    beforeEach(() => {
      adapter = class extends Base {};
      new adapter(Object);
    });

    afterEach(() => {
      const adapters = OrmAdapter.adapters();
      const index = adapters.indexOf(adapter);
      if (index !== -1) adapters.splice(index, 1);
    });

    describe("adapters", () => {
      it("is expected to include(adapter)", () => {
        expect(OrmAdapter.adapters()).toContain(adapter);
      });
    });
  });
});
