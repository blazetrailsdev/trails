import { describe, it, expect } from "vitest";
import { fixtures } from "../../support/use-fixtures.js";
import { CpkBook, CpkOrder, CpkAuthor } from "../../models/cpk.js";
import { sql as arelSql } from "@blazetrails/arel";

const sorted = (r: Map<unknown, unknown>) => [...r.values()].map(Number).sort((a, b) => a - b);
const ordered = (r: Map<unknown, unknown>) => [...r.values()].map(Number);

describe("CpkBook grouped calculation over a composite-key belongs_to aliases the aggregate", () => {
  const { self } = fixtures([]);

  async function seedOrders(): Promise<void> {
    await CpkAuthor.create({ id: 1, name: "Author One" });
    const orders = new Map<number, CpkOrder>();
    for (const id of [1, 2, 3]) {
      orders.set(id, await CpkOrder.create({ id: [1, id], status: `s-${id}` }));
    }
    const books: Array<[number, number]> = [
      [1, 1],
      [2, 2],
      [3, 2],
      [4, 2],
      [5, 3],
      [6, 3],
    ];
    for (const [bookId, orderId] of books) {
      await CpkBook.create({
        id: [1, bookId],
        title: `book-${bookId}`,
        revision: 1,
        order: orders.get(orderId),
      });
    }
  }

  it("group by a composite-key belongs_to projects the aggregate as count_all", async () => {
    await seedOrders();
    const sqls = await self().captureSql({}, async () => {
      expect(sorted(await CpkBook.group("order").count())).toEqual([1, 2, 3]);
    });

    const groupedSql = sqls.find((s) => /GROUP BY/i.test(s));
    expect(groupedSql).toMatch(/AS ["`]?count_all["`]?/i);
    expect(groupedSql).not.toMatch(/AS ["`]?val["`]?/i);
  });

  it("group by a composite-key belongs_to can order by the aggregate alias", async () => {
    await seedOrders();
    expect(
      ordered(await CpkBook.group("order").order(arelSql("count_all DESC")).limit(2).count()),
    ).toEqual([3, 2]);
  });

  it("group by a composite-key belongs_to aliases a sum as sum_order_id", async () => {
    await seedOrders();
    const sqls = await self().captureSql({}, async () => {
      expect(sorted(await CpkBook.group("order").sum("order_id"))).toEqual([1, 6, 6]);
    });

    const groupedSql = sqls.find((s) => /GROUP BY/i.test(s));
    expect(groupedSql).toMatch(/AS ["`]?sum_order_id["`]?/i);
  });
});
