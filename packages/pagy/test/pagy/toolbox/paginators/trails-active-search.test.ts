import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { TrailsActiveSearch } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";
import * as MockTrailsActiveSearch from "../../../mocks/trails-active-search.js";
import { pagySearch, sequence } from "../../../mocks/results.js";

type Result = [TrailsActiveSearch, MockTrailsActiveSearch.Results];

describe("Pagy::TrailsActiveSearchPaginator", () => {
  useTestCase();

  const app = () => new MockApp();

  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      it("paginates with defaults", async () => {
        const args = pagySearch(MockTrailsActiveSearch.Model, "a");
        const [pagy, results] = (await app().pagy("trailsActiveSearch", args, {
          page: 1,
          limit: 10,
        })) as Result;

        expect(pagy).toBeInstanceOf(Pagy.TrailsActiveSearch);
        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(10);

        expect(results).toBeInstanceOf(MockTrailsActiveSearch.Results);
        expect([...results]).toEqual(sequence("a").slice(0, 10));
      });

      it("paginates with keyword options and block", async () => {
        const args = pagySearch(
          MockTrailsActiveSearch.Model,
          "b",
          { prefix: "kw-" },
          () => "block-",
        );
        const [pagy, results] = (await app().pagy("trailsActiveSearch", args, {
          page: 3,
          limit: 20,
        })) as Result;

        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(20);
        expect([...results][0]).toBe("kw-block-b-41");
        expect([...results].length).toBe(20);
      });

      it("applies the chained calls to the query", async () => {
        const args = pagySearch(MockTrailsActiveSearch.Model, "a")
          .filter({ suffix: "5" })
          .sort("desc");
        const [pagy, results] = (await app().pagy("trailsActiveSearch", args, {
          page: 2,
          limit: 10,
        })) as Result;

        expect(pagy.count).toBe(100);
        expect(pagy.page).toBe(2);
        expect([...results]).toEqual([
          "a-895",
          "a-885",
          "a-875",
          "a-865",
          "a-855",
          "a-845",
          "a-835",
          "a-825",
          "a-815",
          "a-805",
        ]);
      });

      it("uses the :search_method option", async () => {
        class Model extends MockTrailsActiveSearch.Model {
          static customSearch(...args: unknown[]): MockTrailsActiveSearch.Query {
            return this.search(...args);
          }
        }
        const args = pagySearch(Model, "b");
        const [pagy, results] = (await app().pagy("trailsActiveSearch", args, {
          page: 2,
          limit: 10,
          searchMethod: "customSearch",
        })) as Result;

        expect(pagy.count).toBe(1000);
        expect([...results][0]).toBe("b-11");
      });
    });

    describe("Passive Mode (ActiveSearch::Results)", () => {
      it("paginates from existing results", async () => {
        const results = MockTrailsActiveSearch.Model.search("a").limit(25).offset(75).results;
        const pagy = (await app().pagy("trailsActiveSearch", results)) as TrailsActiveSearch;

        expect(pagy).toBeInstanceOf(Pagy.TrailsActiveSearch);
        expect(pagy.page).toBe(4);
        expect(pagy.limit).toBe(25);
        expect(pagy.count).toBe(1000);
        expect(pagy.from).toBe(76);
        expect([...results][0]).toBe("a-76");
      });

      it("paginates from results without offset", async () => {
        const results = MockTrailsActiveSearch.Model.search("b").results;
        const pagy = (await app().pagy("trailsActiveSearch", results)) as TrailsActiveSearch;

        expect(pagy.page).toBe(1);
        expect(pagy.limit).toBe(10);
        expect(pagy.count).toBe(1000);
      });
    });
  });
});
