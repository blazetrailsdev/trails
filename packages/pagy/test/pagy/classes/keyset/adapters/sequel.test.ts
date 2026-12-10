import { describe, it } from "vitest";

describe("Pagy::Keyset::Adapters::Sequel Specs", () => {
  describe("#extract_keyset", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("extracts standard column ordering", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("extracts symbol ordering", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("returns empty hash if no order", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("extracts the first ordering only", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("raises TypeError for unsupported order types", () => {});
  });

  describe("#keyset_attributes_from", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("extracts keyset attributes from a record", () => {});
  });

  describe("#quoted_identifiers", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("returns properly quoted identifiers", () => {});
  });

  describe("#typecast", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("typecasts string inputs to model types", () => {});
  });

  describe("#ensure_select", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("does nothing if no select is applied", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("adds keyset columns if select is restricted", () => {});
  });

  describe("#apply_where", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("applies the predicate to the query", () => {});
  });
});
