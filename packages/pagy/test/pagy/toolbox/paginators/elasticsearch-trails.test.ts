import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { ElasticsearchTrails } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";
import * as MockElasticsearchTrails from "../../../mocks/elasticsearch-trails.js";
import { pagySearch } from "../../../mocks/results.js";

describe("Pagy::ElasticsearchRailsPaginator", () => {
  useTestCase();

  const app = () => new MockApp();

  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      it("paginates with defaults (Standard Model)", async () => {
        const args = pagySearch(MockElasticsearchTrails.Model, "a");
        const [pagy, response] = (await app().pagy("elasticsearchTrails", args, {
          page: 1,
          limit: 10,
        })) as [ElasticsearchTrails, MockElasticsearchTrails.Response];

        expect(pagy).toBeInstanceOf(Pagy.ElasticsearchTrails);
        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(10);

        expect(response).toBeInstanceOf(MockElasticsearchTrails.Response);
        expect(response.records[0]).toBe("R-a-1");
      });

      it("paginates with ES7 Model (Total as Hash)", async () => {
        const args = pagySearch(MockElasticsearchTrails.ModelES7, "b");
        const [pagy, response] = (await app().pagy("elasticsearchTrails", args, {
          page: 2,
          limit: 20,
        })) as [ElasticsearchTrails, unknown];

        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(2);
        expect(response).toBeInstanceOf(MockElasticsearchTrails.ResponseES7);
      });

      it("paginates with ES5 Model (response method)", async () => {
        const args = pagySearch(MockElasticsearchTrails.ModelES5, "a");
        const [pagy, response] = (await app().pagy("elasticsearchTrails", args, {
          page: 1,
          limit: 10,
        })) as [ElasticsearchTrails, unknown];

        expect(pagy.count).toBe(1000);
        expect(response).toBeInstanceOf(MockElasticsearchTrails.ResponseES5);
      });

      it("handles Hash queries (Active Mode)", async () => {
        const query = { query: { match: "a" } };
        const args = pagySearch(MockElasticsearchTrails.Model, query, {});

        const [pagy, response] = (await app().pagy("elasticsearchTrails", args, {
          page: 1,
          limit: 10,
        })) as [ElasticsearchTrails, MockElasticsearchTrails.Response];

        expect(pagy.count).toBe(1000);
        expect(response.search.definition).toEqual(query);
      });
    });

    describe("Passive Mode (Existing Response)", () => {
      const paginate = async (response: unknown) =>
        (await app().pagy("elasticsearchTrails", response)) as ElasticsearchTrails;

      it("paginates from existing response (Standard)", async () => {
        const response = MockElasticsearchTrails.Model.search("a", { from: 20, size: 10 });
        const pagy = await paginate(response);

        expect(pagy).toBeInstanceOf(Pagy.ElasticsearchTrails);
        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(10);
        expect(pagy.count).toBe(1000);
      });

      it("paginates from existing response (ES7)", async () => {
        const response = MockElasticsearchTrails.ModelES7.search("b", { from: 40, size: 20 });
        const pagy = await paginate(response);

        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(20);
        expect(pagy.count).toBe(1000);
      });

      it("paginates from existing response (ES5)", async () => {
        const response = MockElasticsearchTrails.ModelES5.search("a", { from: 0, size: 15 });
        const pagy = await paginate(response);

        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(15);
        expect(pagy.count).toBe(1000);
      });

      it("extracts params from DSL object (to_hash)", async () => {
        const dslQuery = new MockElasticsearchTrails.DslSearch({ from: 10, size: 10 });
        const response = MockElasticsearchTrails.Model.search(dslQuery);

        const pagy = await paginate(response);

        expect(pagy.page).toBe(2);
        expect(pagy.limit).toBe(10);
      });

      it("extracts params from Hash definition", async () => {
        const response = MockElasticsearchTrails.Model.search({ from: 10, size: 5 });

        const pagy = await paginate(response);

        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(5);
      });

      it("extracts params from options (when definition has no params)", async () => {
        const response = MockElasticsearchTrails.Model.search("a", { from: 30, size: 10 });

        const pagy = await paginate(response);

        expect(pagy.page).toBe(4);
        expect(pagy.limit).toBe(10);
      });

      it("defaults limit to 10 if zero/missing", async () => {
        const response = MockElasticsearchTrails.Model.search("a", { size: 0 });
        const pagy = await paginate(response);

        expect(pagy.limit).toBe(10);
      });
    });
  });
});
