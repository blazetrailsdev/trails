import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { describe, expect, it } from "vitest";

import { Pagy } from "../../lib/index.js";
import type { Options } from "../../lib/index.js";
import { assertOutput } from "../helpers/io.js";
import { Pet, useModels } from "../helpers/models.js";

describe("Pagy Deprecated Code", () => {
  useModels();

  it("does not load the next module", () => {
    expect(Pagy.NextError ?? null).toBeNull();
  });

  describe("Deprecated :max_pages option", () => {
    it("works with Offset", async () => {
      await assertOutput(null, /:maxPages/, () => {
        const options: Options = {
          count: 100,
          limit: 10,
          maxPages: 5,
          page: 6,
          raiseRangeError: true,
        };
        expect(() => new Pagy.Offset(options)).toThrow(Pagy.RangeError);
      });
    });

    it("works with Countless", async () => {
      await assertOutput(null, /:maxPages/, () => {
        const pagy = new Pagy.Offset.Countless({ page: 10, maxPages: 5 });
        expect(pagy.page).toBe(5);
      });
    });

    it("works with Keynav", async () => {
      await assertOutput(null, /:maxPages/, async () => {
        const set = Pet.order(":id");
        const pagy = await Pagy.Keyset.Keynav.new(set, {
          page: ["key", 5, 5, [40]],
          limit: 10,
          maxPages: 4,
        });
        expect(pagy.next).toBeNull();
      });
    });
  });

  describe("Deprecated :client_max_limit option", () => {
    it("works with Offset", async () => {
      await assertOutput(null, /:clientMaxLimit/, () => {
        const pagy = new Pagy.Offset({ limit: 10, clientMaxLimit: 5 });
        expect(pagy.options.clientLimit).toBe(5);
        expect(pagy.options.clientMaxLimit ?? null).toBeNull();
      });
    });

    it("works with the resolve_limit", async () => {
      await assertOutput(null, /:clientMaxLimit/, () => {
        const limit = new Pagy.Request({
          request: { baseUrl: "http://example.com", params: { limit: 21 } },
          clientMaxLimit: 30,
        }).resolveLimit();
        expect(limit).toBe(21);
      });
    });
  });

  describe("Deprecated :max_limit option", () => {
    it("works with Offset", async () => {
      await assertOutput(null, /:maxLimit/, () => {
        const pagy = new Pagy.Offset({ limit: 10, maxLimit: 5 });
        expect(pagy.options.clientLimit).toBe(5);
        expect(pagy.options.maxLimit ?? null).toBeNull();
      });
    });

    it("works with the resolve_limit", async () => {
      await assertOutput(null, /:maxLimit/, () => {
        const limit = new Pagy.Request({
          request: { baseUrl: "http://example.com", params: { limit: 21 } },
          maxLimit: 30,
        }).resolveLimit();
        expect(limit).toBe(21);
      });
    });
  });

  describe("Deprecated Configurable methods", () => {
    it("works with Pagy.options", async () => {
      await assertOutput(null, /Pagy.options/, () => {
        Pagy.options();
      });
    });

    it("works with Pagy.sync_javascript", async () => {
      const destination = fs.mkdtempSync(path.join(os.tmpdir(), "pagy-api-"));
      try {
        await assertOutput(null, /Pagy.sync_javascript/, () => {
          const targets = ["pagy.js", "pagy.min.js"];
          Pagy.syncJavascript(destination, ...targets);
        });
      } finally {
        fs.rmSync(destination, { recursive: true, force: true });
      }
    });
  });
});
