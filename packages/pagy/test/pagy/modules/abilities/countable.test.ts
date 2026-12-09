import { describe, expect, it } from "vitest";

import { Countable } from "../../../../lib/index.js";
import { Pet, useModels } from "../../../helpers/models.js";

describe("Pagy::Countable Specs", () => {
  useModels();

  const countable = Countable;

  it("counts arrays using size", async () => {
    expect(await countable.getCount([1, 2, 3, 4], {})).toBe(4);
  });

  describe("Sequel Dataset Logic", () => {
    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("counts using simple count", () => {});

    // PERMANENT-SKIP: packages/pagy/CLAUDE.md, "Sequel is not ported (`Keyset::Adapters::Sequel`)".
    it.skip("handles grouped Sequel datasets", () => {});
  });

  describe("ActiveRecord Logic", () => {
    const arCollection = () => Pet.all();
    const size = (count: unknown): number =>
      count instanceof Map ? count.size : Object.keys(count as object).length;

    it("counts using count(:all) standard path", async () => {
      const expectedCount = await Pet.count();
      expect(await countable.getCount(arCollection(), {})).toBe(expectedCount);
    });

    it("handles grouped Activerecord relation (Hash method)", async () => {
      const groupedRelation = Pet.group(":animal");

      const result = await countable.getCount(groupedRelation, {});

      expect(result).toBe(size(await groupedRelation.count()));
    });

    it("handles grouped Activerecord relation (count_over method)", async () => {
      const groupedRelation = Pet.group(":animal");

      const result = await countable.getCount(groupedRelation, { countOver: true });

      expect(result).toBe(size(await groupedRelation.count()));
    });

    it("ignores count_over if no group values", async () => {
      const result = await countable.getCount(arCollection(), { countOver: true });

      expect(result).toBe(await Pet.count());
    });
  });
});
