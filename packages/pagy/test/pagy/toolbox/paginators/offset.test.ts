import { Relation } from "@blazetrails/activerecord";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Offset } from "../../../../lib/index.js";
import { Pet, range, rows, useModels } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::OffsetPaginator Specs", () => {
  useModels();

  const collection = () => range(1, 20);

  describe("with Array", () => {
    it("paginates array", async () => {
      const app = new MockApp({ params: { page: 2 } });
      const [pagy, results] = (await app.pagy(collection(), { limit: 5 })) as [Offset, number[]];

      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(pagy.count).toBe(20);
      expect(pagy.page).toBe(2);
      expect(pagy.limit).toBe(5);
      expect(results).toEqual([6, 7, 8, 9, 10]);
    });

    it("returns empty records on an out-of-range page served as an empty page", async () => {
      const app = new MockApp({ params: { page: 9 } });
      const [pagy, results] = (await app.pagy(collection(), { limit: 5 })) as [Offset, number[]];

      expect(pagy.in).toBe(0);
      expect(results).toEqual([]);
    });

    it("returns empty records on an out-of-range page with a huge page number", async () => {
      const app = new MockApp({ params: { page: "9".repeat(25) } });
      const [pagy, results] = (await app.pagy(collection(), { limit: 5 })) as [Offset, number[]];

      expect(pagy.in).toBe(0);
      expect(results).toEqual([]);
    });

    it("prioritizes params limit over option limit (when allowed)", async () => {
      const app = new MockApp({ params: { page: 1, limit: 5 } });
      const [pagy, results] = (await app.pagy(collection(), { limit: 10, clientLimit: 20 })) as [
        Offset,
        number[],
      ];

      expect(pagy.page).toBe(1);
      expect(pagy.limit).toBe(5);
      expect(results).toEqual([1, 2, 3, 4, 5]);
    });
  });

  describe("with ActiveRecord", () => {
    it("paginates relation", async () => {
      const collection = Pet.order(":id");
      const app = new MockApp({ params: { page: 2 } });
      const [pagy, results] = (await app.pagy(collection, { limit: 5 })) as [Offset, unknown];

      expect(pagy).toBeInstanceOf(Pagy.Offset);
      expect(pagy.count).toBe(50);
      expect(pagy.page).toBe(2);
      expect(pagy.limit).toBe(5);

      expect((await rows(results))[0].id).toBe(6);
      expect((await rows(results)).at(-1)!.id).toBe(10);
      expect(results).toBeInstanceOf(Relation);
    });

    it("respects existing counts", async () => {
      const app = new MockApp();
      const collection = Pet.none();
      const [pagy] = (await app.pagy(collection, { count: 1000, limit: 5 })) as [Offset];

      expect(pagy.count).toBe(1000);
      expect(pagy.last).toBe(200);
    });
  });

  describe("with Sequel", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("paginates dataset", () => {});
  });
});
