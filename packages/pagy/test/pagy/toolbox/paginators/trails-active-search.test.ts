import { describe, it } from "vitest";

describe("Pagy::TrailsActiveSearchPaginator", () => {
  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates with defaults", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates with keyword options and block", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("applies the chained calls to the query", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("uses the :search_method option", () => {});
    });
    describe("Passive Mode (ActiveSearch::Results)", () => {
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates from existing results", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates from results without offset", () => {});
    });
  });
});
