import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Keyset } from "../../../../lib/index.js";
import { Pet, rows, useModels } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::KeysetPaginator", () => {
  useModels();

  describe("with ActiveRecord", () => {
    const collection = () => Pet.order(":id");

    it("paginates using request defaults (first page)", async () => {
      const app = new MockApp({ params: {} });
      const [pagy, records] = (await app.pagy("keyset", collection(), { limit: 5 })) as [
        Keyset,
        unknown,
      ];

      expect(pagy).toBeInstanceOf(Pagy.Keyset);
      expect(pagy.limit).toBe(5);
      expect((await rows(records)).length).toBe(5);
      expect((await rows(records))[0].id).toBe(1);
      expect((await rows(records)).at(-1)!.id).toBe(5);
    });

    it("paginates using request page token", async () => {
      const p1 = await Pagy.Keyset.new(collection(), { limit: 5 });
      const token = p1.next;
      expect(token).not.toBeNull();

      const app = new MockApp({ params: { page: token } });
      const [, records] = (await app.pagy("keyset", collection(), { limit: 5 })) as [
        Keyset,
        unknown,
      ];

      expect((await rows(records))[0].id).toBe(6);
    });

    it("prioritizes options[:page] over request", async () => {
      const p1 = await Pagy.Keyset.new(collection(), { limit: 5 });
      const token = p1.next;

      const app = new MockApp({ params: {} });
      const [, records] = (await app.pagy("keyset", collection(), { page: token, limit: 5 })) as [
        Keyset,
        unknown,
      ];

      expect((await rows(records))[0].id).toBe(6);
    });
  });

  describe("with Sequel", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("paginates using request defaults", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("paginates using request page token", () => {});
  });
});
