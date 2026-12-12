import { describe, it, expect } from "vitest";
import { AssociationQueryValue } from "../../../../lib/relation/predicate-builder/association-query-value.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { CpkBook, CpkOrder } from "../../../models/cpk.js";

const queriesOf = (av: AssociationQueryValue) =>
  av.queries().map((query) => (query instanceof Map ? Object.fromEntries(query) : query));

describe("AssociationQueryValue", () => {
  describe("scalar primary key", () => {
    it("extracts the id from a record-like value", () => {
      const value = { id: 7, title: "x" };
      const av = new AssociationQueryValue(
        { joinForeignKey: "author_id", joinPrimaryKey: () => "id" } as never,
        value,
      );
      expect(av.queries()).toEqual([{ author_id: [7] }]);
    });

    it("wraps a scalar value in a single-element array", () => {
      const av = new AssociationQueryValue(
        { joinForeignKey: "author_id", joinPrimaryKey: () => "id" } as never,
        42,
      );
      expect(av.queries()).toEqual([{ author_id: [42] }]);
    });

    it("maps an array of records to an id list", () => {
      const v1 = { id: 1 };
      const v2 = { id: 2 };
      const av = new AssociationQueryValue(
        { joinForeignKey: "author_id", joinPrimaryKey: () => "id" } as never,
        [v1, v2],
      );
      expect(av.queries()).toEqual([{ author_id: [1, 2] }]);
    });
  });

  describe("composite primary key (query_constraints)", () => {
    it("extracts a tuple from a single record using the pk columns", () => {
      const comment = { blog_id: 11, blog_post_id: 22, body: "hi" };
      const av = new AssociationQueryValue(
        {
          joinForeignKey: ["blog_id", "id"],
          joinPrimaryKey: () => ["blog_id", "blog_post_id"],
        } as never,
        comment,
      );
      expect(queriesOf(av)).toEqual([{ blog_id: 11, id: 22 }]);
    });

    it("extracts tuples from an array of records", () => {
      const c1 = { blog_id: 11, blog_post_id: 22 };
      const c2 = { blog_id: 12, blog_post_id: 33 };
      const av = new AssociationQueryValue(
        {
          joinForeignKey: ["blog_id", "id"],
          joinPrimaryKey: () => ["blog_id", "blog_post_id"],
        } as never,
        [c1, c2],
      );
      expect(queriesOf(av)).toEqual([
        { blog_id: 11, id: 22 },
        { blog_id: 12, id: 33 },
      ]);
    });

    it("uses readAttribute('id') when a pk column is literally 'id' (id_value parity)", () => {
      const record = {
        blog_id: 5,
        id: [5, 99],
        id_value: 99,
      };
      const av = new AssociationQueryValue(
        {
          joinForeignKey: ["blog_id", "blog_post_id"],
          joinPrimaryKey: () => ["blog_id", "id"],
        } as never,
        record,
      );
      expect(queriesOf(av)).toEqual([{ blog_id: 5, blog_post_id: 99 }]);
    });

    it("returns null tuple entries when value is null", () => {
      const av = new AssociationQueryValue(
        {
          joinForeignKey: ["blog_id", "id"],
          joinPrimaryKey: () => ["blog_id", "blog_post_id"],
        } as never,
        [null],
      );
      expect(queriesOf(av)).toEqual([{ blog_id: null, id: null }]);
    });
  });

  describe("composite foreign key with a Relation value", () => {
    fixtures(["cpkOrders", "cpkBooks"]);

    it("matches the relation's primary key tuples, not each column on its own", async () => {
      const first = await CpkOrder.create({ id: [1, 2] });
      const second = await CpkOrder.create({ id: [5, 6] });
      const book = await (first as any).books.create({ id: [3, 4] });
      const stray = await (second as any).books.create({ id: [7, 8] });
      await stray.updateColumn("shop_id", 1);

      const books = await CpkBook.where({ order: CpkOrder.all() });
      const ids = books.map((b) => b.id);
      expect(ids).toContainEqual(book.id);
      expect(ids).not.toContainEqual(stray.id);
    });
  });
});
