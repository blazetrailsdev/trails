import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { TypesenseTrails } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";
import { pagySearch } from "../../../mocks/results.js";
import * as MockTypesenseTrails from "../../../mocks/typesense-trails.js";

type Result = [TypesenseTrails, MockTypesenseTrails.Results];

describe("Pagy::TypesenseRailsPaginator", () => {
  useTestCase();

  const app = () => new MockApp();

  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      it("paginates with defaults", async () => {
        const args = pagySearch(MockTypesenseTrails.Model, "a", "name");
        const [pagy, results] = (await app().pagy("typesenseTrails", args, {
          page: 1,
          limit: 10,
        })) as Result;

        expect(pagy).toBeInstanceOf(Pagy.TypesenseTrails);
        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(10);

        expect(results).toBeInstanceOf(MockTypesenseTrails.Results);
        expect(results.rawAnswer.hits[0]).toBe("a-1");
        expect(results.rawAnswer.hits.length).toBe(10);
      });

      it("paginates with custom options", async () => {
        const args = pagySearch(MockTypesenseTrails.Model, "b", "name");
        const [pagy, results] = (await app().pagy("typesenseTrails", args, {
          page: 2,
          limit: 20,
        })) as Result;

        expect(pagy.page).toBe(2);
        expect(pagy.limit).toBe(20);

        expect(results.rawAnswer.page).toBe(2);
        expect(results.rawAnswer.hits[0]).toBe("b-21");
        expect(results.rawAnswer.hits.at(-1)).toBe("b-40");
      });
    });

    describe("Passive Mode (Results object)", () => {
      it("paginates from existing results", async () => {
        const results = new MockTypesenseTrails.Results("a", { page: 3, perPage: 15 });

        const pagy = (await app().pagy("typesenseTrails", results)) as TypesenseTrails;

        expect(pagy).toBeInstanceOf(Pagy.TypesenseTrails);
        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(15);
        expect(pagy.count).toBe(1000);
      });
    });
  });
});
