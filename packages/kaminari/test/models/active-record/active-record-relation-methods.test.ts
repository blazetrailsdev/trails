import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import "../../test-helper.js";
import {
  Authorship,
  Book,
  Cat,
  CurrentAuthorship,
  Dog,
  Insect,
  Mammal,
  Readership,
  User,
} from "../../fake-app/active-record/models.js";
import { Base } from "@blazetrails/activerecord";

type Payload = { sql: string; name: string };

const subscribe = (block: (payload: Payload) => void) =>
  Notifications.subscribe("sql.active_record", (...args: unknown[]) => {
    block(args.at(-1) as Payload);
  });

describe("ActiveRecordRelationMethodsTest", () => {
  describe("#total_count", () => {
    let author: User;
    let books: Book[];
    let readers: User[];

    beforeEach(async () => {
      author = await User.createBang({ name: "author" });
      const author2 = await User.createBang({ name: "author2" });
      const author3 = await User.createBang({ name: "author3" });
      books = [];
      for (let i = 0; i < 2; i++)
        books.push(await author.booksAuthored.createBang({ title: `title00${i}` }));
      for (let i = 0; i < 3; i++) await author2.booksAuthored.createBang({ title: `title00${i}` });
      for (let i = 0; i < 4; i++)
        await author3.booksAuthored.createBang({ title: `subject00${i}` });
      readers = [];
      for (let i = 0; i < 4; i++) readers.push(await User.createBang({ name: "reader" }));
      for (const book of books) await book.readers.push(...readers);
    });

    afterEach(async () => {
      await Book.deleteAll();
      await User.deleteAll();
      await Readership.deleteAll();
    });

    it("total_count on not yet loaded Relation", async () => {
      expect(await User.where("1 = 0").page(1).totalCount()).toBe(0);
      expect(await User.where("1 = 0").page(1).per(10).totalCount()).toBe(0);
      expect(await User.page(1).totalCount()).toBe(7);
      expect(await User.page(1).per(10).totalCount()).toBe(7);
      expect(await User.page(2).totalCount()).toBe(7);
      expect(await User.page(2).per(10).totalCount()).toBe(7);
      expect(await User.page(2).per(2).totalCount()).toBe(7);
    });

    it("total_count on loaded Relation", async () => {
      expect(await (await User.where("1 = 0").page(1).load()).totalCount()).toBe(0);
      expect(await (await User.where("1 = 0").page(1).per(10).load()).totalCount()).toBe(0);
      expect(await (await User.page(1).load()).totalCount()).toBe(7);
      expect(await (await User.page(1).per(10).load()).totalCount()).toBe(7);
      expect(await (await User.page(2).load()).totalCount()).toBe(7);
      expect(await (await User.page(2).per(10).load()).totalCount()).toBe(7);
      expect(await (await User.page(2).per(2).load()).totalCount()).toBe(7);
      expect(await (await User.page(1).per(2).padding(6).load()).totalCount()).toBe(7);

      const oldMaxPerPage = User.maxPerPage();
      User.maxPaginatesPer(5);
      expect(await (await User.page(1).per(100).load()).totalCount()).toBe(7);
      expect(await (await User.page(2).per(100).load()).totalCount()).toBe(7);
      User.maxPaginatesPer(oldMaxPerPage);
    });

    it("total_count with per(0)", async () => {
      expect(await User.where("1 = 0").page().per(0).totalCount()).toBe(0);
      expect(await User.page().per(0).totalCount()).toBe(7);
      expect(await (await User.where("1 = 0").page().per(0).load()).totalCount()).toBe(0);
      expect(await (await User.page().per(0).load()).totalCount()).toBe(7);
    });

    it("total_count after unscoping limit", async () => {
      expect(await User.page(1).unscope(":limit").totalCount()).toBe(7);
      expect(await (await User.page(1).unscope(":limit").load()).totalCount()).toBe(7);
      expect(await (await User.page(2).per(2).unscope(":limit").load()).totalCount()).toBe(7);
    });

    it("total_count after unscoping limit with max_pages", async () => {
      try {
        User.maxPages(10);

        expect(await User.page(1).unscope(":limit").totalCount()).toBe(7);
      } finally {
        User.maxPages(null);
      }
    });

    it("total_count with per(0) and max_pages", async () => {
      try {
        User.maxPages(10);

        expect(await User.page().per(0).totalCount()).toBe(7);
        expect(await (await User.page().per(0).load()).totalCount()).toBe(7);
      } finally {
        User.maxPages(null);
      }
    });

    it("it should reset total_count memoization when the scope is cloned", async () => {
      const scope = User.page();
      await scope.totalCount();
      expect(await scope.where({ name: "author" }).totalCount()).toBe(1);
    });

    it("it should successfully count the results when the scope includes an order which references a generated column", async () => {
      expect(await author.readers().byReadCount().page(1).totalCount()).toBe(readers.length);
    });

    it("it should keep includes and successfully count the results when the scope use conditions on includes", async () => {
      expect(
        await User.includes("booksAuthored")
          .references("books")
          .where("books.title LIKE 'title00%'")
          .page(1)
          .totalCount(),
      ).toBe(2);
    });

    it("it should keep eager_load and successfully count the results when the scope use conditions on eager_load without references", async () => {
      expect(
        await User.eagerLoad("booksAuthored")
          .where("books.title LIKE 'title00%'")
          .page(1)
          .totalCount(),
      ).toBe(2);
      expect(
        await User.eagerLoad("booksAuthored")
          .merge(Book.where("title LIKE 'title00%'"))
          .page(1)
          .totalCount(),
      ).toBe(2);
      expect(
        await Authorship.eagerLoad("user")
          .merge(User.where({ name: "author" }))
          .page(1)
          .totalCount(),
      ).toBe(2);
    });

    it("it should keep includes and successfully count the results when the scope use conditions on includes that are eager loaded along with eager_load", async () => {
      expect(
        await User.eagerLoad("addresses")
          .includes("booksAuthored")
          .where("books.title LIKE 'title00%'")
          .page(1)
          .totalCount(),
      ).toBe(2);
      expect(
        await User.eagerLoad("addresses")
          .includes("booksAuthored")
          .merge(Book.where("title LIKE 'title00%'"))
          .page(1)
          .totalCount(),
      ).toBe(2);
    });

    it("it should count each record once with eager_load of a has_many association", async () => {
      expect(await User.eagerLoad("booksAuthored").page(1).totalCount()).toBe(7);
    });

    it("when the Relation has custom select clause", async () => {
      await expect(User.select("*, 1 as one").page(1).totalCount()).resolves.not.toThrow();
    });

    it("it should ignore the options for rails 4.1+ when total_count receives options", async () => {
      expect(await User.page(1).totalCount("name", { distinct: true })).toBe(7);
    });

    it("it should not throw exception by passing options to count when the scope returns an ActiveSupport::OrderedHash", async () => {
      await expect(
        author.readers().byReadCount().page(1).totalCount("name", { distinct: true }),
      ).resolves.not.toThrow();
    });

    it("it counts the number of rows, not the number of keys, with an alias field", async () => {
      for (const book of books) await book.readers.push(...readers.slice(0, 2));

      expect(
        await Readership.select("user_id, count(user_id) as read_count, book_id")
          .group("user_id", "book_id")
          .page(1)
          .totalCount(),
      ).toBe(8);
    });

    it("it counts the number of rows, not the number of keys without an alias field", async () => {
      for (const book of books) await book.readers.push(...readers.slice(0, 2));

      expect(
        await Readership.select("user_id, count(user_id), book_id")
          .group("user_id", "book_id")
          .page(1)
          .totalCount(),
      ).toBe(8);
    });

    it("throw an exception when calculating total_count when the query includes column aliases used by a group-by clause", async () => {
      expect(
        await Book.joins({ authorships: "user" })
          .select("users.name as author_name")
          .group("users.name")
          .page(1)
          .totalCount(),
      ).toBe(3);
    });

    it('total_count is calculable with page 1 per "5" (the string)', async () => {
      expect(await (await User.page(1).per("5").load()).totalCount()).toBe(7);
    });

    it("calculating total_count with GROUP BY ... HAVING clause", async () => {
      expect(
        await Authorship.group("user_id").having("COUNT(book_id) >= 3").page(1).totalCount(),
      ).toBe(2);
    });

    it("calculating total_count with GROUP BY ... HAVING clause with model that has default scope", async () => {
      expect(
        await CurrentAuthorship.group("user_id").having("COUNT(book_id) >= 3").page(1).totalCount(),
      ).toBe(2);
    });

    it("calculating total_count with GROUP BY ... HAVING clause and custom select clause", async () => {
      expect(
        await Authorship.select("user_id, COUNT(book_id)")
          .group("user_id")
          .having("COUNT(book_id) >= 3")
          .page(1)
          .totalCount(),
      ).toBe(2);
    });

    it.skipIf(Base.connectionDbConfig().adapter === "postgresql")(
      "calculating total_count with GROUP BY ... HAVING clause that refers to a select alias",
      async () => {
        expect(
          await Authorship.select("user_id, COUNT(book_id) AS books_count")
            .group("user_id")
            .having("books_count >= 3")
            .page(1)
            .totalCount(),
        ).toBe(2);
      },
    );

    it("calculating total_count with DISTINCT and GROUP BY clause", async () => {
      expect(await User.distinct().group("name").page(1).totalCount()).toBe(4);
      expect(await User.select("name", "age").distinct().group("name").page(1).totalCount()).toBe(
        4,
      );
    });

    it("calculating total_count with GROUP BY clause and a column name", async () => {
      expect(await Authorship.group("user_id").page(1).totalCount("book_id")).toBe(3);
    });

    it("calculating total_count with GROUP BY clause on an empty Relation", async () => {
      expect(await User.none().group("name").page(1).totalCount()).toBe(0);
      expect(await User.where("1 = 0").group("name").page(1).totalCount()).toBe(0);
    });

    it("calculating total_count with GROUP BY clause counts the groups in the database", async () => {
      const queries: string[] = [];
      const subscriber = subscribe((payload) => {
        if (payload.name !== "SCHEMA") queries.push(payload.sql);
      });
      try {
        expect(await User.group("name").page(1).totalCount()).toBe(4);
        expect(queries.length).toBe(1);
        expect(queries[0]).toMatch(
          /^SELECT COUNT\(\*\) FROM \(SELECT 1 .* GROUP BY .*\) subquery_for_count$/s,
        );
      } finally {
        Notifications.unsubscribe(subscriber);
      }
    });

    it("calculating STI total_count with GROUP BY clause", async () => {
      for (const [name, type] of [
        ["Fenton", Dog],
        ["Bob", Dog],
        ["Garfield", Cat],
        ["Bob", Cat],
        ["Caine", Insect],
      ] as const)
        await type.createBang({ name });

      expect(await Mammal.group("name").page(1).totalCount()).toBe(3);
    });

    it("total_count with max_pages does not add LIMIT", async () => {
      const queries: string[] = [];
      const subscriber = subscribe((payload) => queries.push(payload.sql));
      try {
        expect(await User.page().totalCount()).toBe(7);
        for (const sql of queries) expect(sql).not.toMatch(/LIMIT/);
      } finally {
        Notifications.unsubscribe(subscriber);
      }
    });

    it('total_count with max_pages adds "LIMIT (max_pages * per_page)" to the count query', async () => {
      const queries: string[] = [];
      const subscriber = subscribe((payload) => queries.push(payload.sql));
      try {
        User.maxPages(10);

        expect(await User.page().totalCount()).toBe(7);
        for (const sql of queries) expect(sql).toMatch(/LIMIT/);
      } finally {
        User.maxPages(null);
        Notifications.unsubscribe(subscriber);
      }
    });
  });
});
