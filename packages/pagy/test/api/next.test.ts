import { afterAll, describe, expect, it, vi } from "vitest";

await vi.hoisted(async () => {
  const { setEnv } = await import("@blazetrails/ruby-compat/process-adapter");
  setEnv("PAGY_NEXT", "true");
});

import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";

import { Pagy } from "../../lib/index.js";
import { Pet, useModels } from "../helpers/models.js";

describe("Pagy Next Mode", () => {
  useModels();

  afterAll(() => {
    setEnv("PAGY_NEXT", undefined);
  });

  async function raised(block: () => unknown): Promise<Error> {
    try {
      await block();
    } catch (error) {
      return error as Error;
    }
    throw new Error("expected the block to raise");
  }

  it("loads the next module", () => {
    expect(Object.hasOwn(ENV, "PAGY_NEXT") ? ENV["PAGY_NEXT"] : null).toBe("true");
  });

  describe("Deprecated :max_pages option", () => {
    it("works with Offset", async () => {
      expect(() => new Pagy.Offset({ page: 10, maxPages: 5 })).toThrow(Pagy.NextError);
      const err = await raised(() => new Pagy.Offset({ page: 10, maxPages: 5 }));
      expect(err.message).toMatch(":maxPages");
    });

    it("works with Countless", async () => {
      expect(() => new Pagy.Offset.Countless({ page: 10, maxPages: 5 })).toThrow(Pagy.NextError);
      const err = await raised(() => new Pagy.Offset.Countless({ page: 10, maxPages: 5 }));
      expect(err.message).toMatch(":maxPages");
    });

    it("works with Keynav", async () => {
      const set = Pet.order(":id");
      await expect(
        Pagy.Keyset.Keynav.new(set, {
          page: ["key", 3, 5, [40], [50]],
          limit: 10,
          maxPages: 4,
        }),
      ).rejects.toThrow(Pagy.NextError);
      const err = await raised(() =>
        Pagy.Keyset.Keynav.new(set, {
          page: ["key", 3, 5, [40], [50]],
          limit: 10,
          maxPages: 4,
        }),
      );
      expect(err.message).toMatch(":maxPages");
    });
  });

  describe("Deprecated :client_max_limit option", () => {
    it("allows client_limit options", () => {
      const pagy = new Pagy.Offset({ limit: 10, clientLimit: 5 });
      expect(pagy.options.clientLimit).toBe(5);
    });

    it("does not warn or translate legacy client_max_limit options", async () => {
      expect(() => new Pagy.Offset({ limit: 10, clientMaxLimit: 5 })).toThrow(Pagy.NextError);
      const err = await raised(() => new Pagy.Offset({ limit: 10, clientMaxLimit: 5 }));
      expect(err.message).toMatch(":clientMaxLimit");
    });

    it("does not warn or translate legacy max_limit options", async () => {
      expect(() => new Pagy.Offset({ limit: 10, maxLimit: 5 })).toThrow(Pagy.NextError);
      const err = await raised(() => new Pagy.Offset({ limit: 10, maxLimit: 5 }));
      expect(err.message).toMatch(":maxLimit");
    });

    it("works with the resolve_limit", () => {
      const limit = new Pagy.Request({
        request: { baseUrl: "http://example.com", params: { limit: 21 } },
        clientMaxLimit: 30,
      }).resolveLimit();
      expect(limit).toBe(20);
    });
  });

  describe("Deprecated Configurable methods", () => {
    it("works with Pagy.options", () => {
      expect(typeof (Pagy as { options?: unknown }).options === "function").toBe(false);
    });

    it("works with Pagy.sync_javascript", () => {
      expect(typeof (Pagy as { syncJavascript?: unknown }).syncJavascript === "function").toBe(
        false,
      );
    });
  });
});
