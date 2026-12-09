import { block } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Searchkick } from "../../../../lib/index.js";
import { useTestCase } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";
import { pagySearch } from "../../../mocks/results.js";
import * as MockSearchkick from "../../../mocks/searchkick.js";

describe("Pagy::SearchkickPaginator", () => {
  useTestCase();

  const app = () => new MockApp();

  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      it("paginates with defaults", async () => {
        const args = pagySearch(MockSearchkick.Model, "a");
        const [pagy, results] = (await app().pagy("searchkick", args, { page: 1, limit: 10 })) as [
          Searchkick,
          MockSearchkick.Results,
        ];

        expect(pagy).toBeInstanceOf(Pagy.Searchkick);
        expect(pagy.count).toBe(1000);
        expect(pagy.page).toBe(1);

        expect(results).toBeInstanceOf(MockSearchkick.Results);
        expect(results.results[0]).toBe("R-a-1");
      });

      it("paginates with options and block", async () => {
        const args = pagySearch(
          MockSearchkick.Model,
          "b",
          { some: "option" },
          block(() => "block-"),
        );
        const [pagy, results] = (await app().pagy("searchkick", args, { page: 2, limit: 10 })) as [
          Searchkick,
          MockSearchkick.Results,
        ];

        expect(pagy.page).toBe(2);
        expect(results.results[0]).toBe("R-block-b-11");
      });
    });

    describe("Passive Mode (Results object)", () => {
      it("paginates from existing results (Legacy/Standard)", async () => {
        const results = MockSearchkick.Model.search("a", { page: 3, perPage: 10 });
        const pagy = (await app().pagy("searchkick", results)) as Searchkick;

        expect(pagy).toBeInstanceOf(Pagy.Searchkick);
        expect(pagy.page).toBe(3);
        expect(pagy.limit).toBe(10);
        expect(pagy.count).toBe(1000);
      });

      it("paginates from existing results (V6 style)", async () => {
        const results = MockSearchkick.ModelV6.search("a", { page: 4, perPage: 20 });
        const pagy = (await app().pagy("searchkick", results)) as Searchkick;

        expect(pagy).toBeInstanceOf(Pagy.Searchkick);
        expect(pagy.page).toBe(4);
        expect(pagy.limit).toBe(20);
        expect(pagy.count).toBe(1000);
      });
    });
  });
});
