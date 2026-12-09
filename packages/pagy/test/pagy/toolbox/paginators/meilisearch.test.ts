import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Meilisearch } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";
import * as MockMeilisearch from "../../../mocks/meilisearch.js";
import { pagySearch } from "../../../mocks/results.js";

describe("Pagy::MeilisearchPaginator", () => {
  useTestCase();

  const app = () => new MockApp();

  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      it("paginates with defaults", async () => {
        const args = pagySearch(MockMeilisearch.Model, "a");
        const [pagy, results] = (await app().pagy("meilisearch", args, { page: 1, limit: 10 })) as [
          Meilisearch,
          MockMeilisearch.Results,
        ];

        expect(pagy).toBeInstanceOf(Pagy.Meilisearch);
        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(10);

        expect(results).toBeInstanceOf(MockMeilisearch.Results);
        expect(results.rawAnswer.hits[0]).toBe("a-1");
        expect(results.rawAnswer.hits.length).toBe(10);
      });

      it("paginates with custom options", async () => {
        const args = pagySearch(MockMeilisearch.Model, "b", { filter: "id > 10" });
        const [pagy, results] = (await app().pagy("meilisearch", args, { page: 2, limit: 20 })) as [
          Meilisearch,
          MockMeilisearch.Results,
        ];

        expect(pagy.page).toBe(2);
        expect(pagy.limit).toBe(20);

        expect(results.rawAnswer.page).toBe(2);
        expect(results.rawAnswer.hits[0]).toBe("b-21");
        expect(results.rawAnswer.hits.at(-1)).toBe("b-40");
      });
    });

    describe("Passive Mode (Results object)", () => {
      it("paginates from existing results", async () => {
        const results = new MockMeilisearch.Results("a", { page: 3, hitsPerPage: 15 });

        const pagy = (await app().pagy("meilisearch", results)) as Meilisearch;

        expect(pagy).toBeInstanceOf(Pagy.Meilisearch);
        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(15);
        expect(pagy.count).toBe(1000);
      });
    });
  });
});
