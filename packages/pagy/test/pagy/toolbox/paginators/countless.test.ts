import { describe, expect, it } from "vitest";

import { Pagy } from "../../../../lib/index.js";
import type { Countless } from "../../../../lib/index.js";
import { Pet, rows, useModels } from "../../../helpers/models.js";
import { MockApp } from "../../../mocks/app.js";

describe("Pagy::CountlessPaginator", () => {
  useModels();

  const collection = () => Pet.all();

  describe("with ActiveRecord", () => {
    it("paginates with defaults", async () => {
      const app = new MockApp();
      const [pagy, records] = (await app.pagy("countless", collection())) as [Countless, unknown];

      expect(pagy).toBeInstanceOf(Pagy.Offset.Countless);
      expect(pagy.page).toBe(3);
      expect((await rows(records)).length).toBe(10);
    });

    it("handles integer page option (skips string parsing)", async () => {
      const app = new MockApp({ params: {} });
      const [pagy, records] = (await app.pagy("countless", collection(), { page: 2 })) as [
        Countless,
        unknown,
      ];

      expect(pagy.page).toBe(2);
      expect((await rows(records)).length).toBe(20);
    });

    it("handles string page param with last hint", async () => {
      const app = new MockApp({ params: { page: "2 5" } });
      const [pagy, records] = (await app.pagy("countless", collection())) as [Countless, unknown];

      expect(pagy.page).toBe(2);
      expect(pagy.last).toBe(5);
      expect((await rows(records)).length).toBe(20);
      expect((await rows(records))[0].id).toBe(21);
    });

    it("serves page 1 for a malformed page param", async () => {
      for (const page of ["abc", "0", "-1"]) {
        const [pagy] = (await new MockApp({ params: { page } }).pagy(
          "countless",
          collection(),
        )) as [Countless];

        expect(pagy.page).toBe(1);
      }
    });

    it("handles string page param without last hint", async () => {
      const app = new MockApp({ params: { page: "2" } });
      const [pagy, records] = (await app.pagy("countless", collection())) as [Countless, unknown];

      expect(pagy.page).toBe(2);
      expect(pagy.last).toBe(3);
      expect((await rows(records)).length).toBe(20);
    });
  });

  describe("with Sequel", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("paginates dataset", () => {});
  });
});
