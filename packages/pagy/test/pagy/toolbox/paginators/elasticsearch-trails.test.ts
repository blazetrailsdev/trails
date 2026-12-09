import { describe, it } from "vitest";

describe("Pagy::ElasticsearchRailsPaginator", () => {
  describe("#paginate", () => {
    describe("Active Mode (pagy_search)", () => {
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates with defaults (Standard Model)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates with ES7 Model (Total as Hash)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates with ES5 Model (response method)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("handles Hash queries (Active Mode)", () => {});
    });
    describe("Passive Mode (Existing Response)", () => {
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates from existing response (Standard)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates from existing response (ES7)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("paginates from existing response (ES5)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("extracts params from DSL object (to_hash)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("extracts params from Hash definition", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("extracts params from options (when definition has no params)", () => {});
      // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Search integrations are not ported (`Search`, `Searcher`, the search paginators)".
      it.skip("defaults limit to 10 if zero/missing", () => {});
    });
  });
});
