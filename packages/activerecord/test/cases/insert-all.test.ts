import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { UnknownAttributeError, RecordNotUnique } from "../../lib/errors.js";
import { ArgumentError } from "@blazetrails/activemodel";
import { Logger } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertEmpty,
  assertNoDifference,
  assertRaises,
  assertInDelta,
  assertChanges,
} from "@blazetrails/activesupport/testing/assertions";
import {
  assertDeprecated,
  assertNotDeprecated,
} from "@blazetrails/activesupport/testing/deprecation";
import { deprecator } from "../../lib/deprecator.js";
import { adapterType } from "../support/test-adapter.js";
import { Time as RubyTime } from "@blazetrails/date";
import { fixtures } from "../support/use-fixtures.js";
import "../support/canonical-model-index.js";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { adapterSupports, itIfSupports } from "../support/supports.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { Base } from "../../lib/base.js";
import { Result } from "../../lib/result.js";
import { Author } from "../models/author.js";
import { Book } from "../models/book.js";
import { Cart } from "../models/cart.js";
import { Category, SpecialCategory } from "../models/category.js";
import { Developer } from "../models/developer.js";
import { Measurement } from "../models/measurement.js";
import { Ship } from "../models/ship.js";
import { Speedometer } from "../models/speedometer.js";

const supportsInsertReturning = adapterSupports("insert_returning");

class ReadonlyNameBook extends Book {
  static {
    this.attrReadonly("name");
  }
}

function getYear(val: unknown): number {
  if (val == null) return 0;
  if (val instanceof RubyTime) return val.getutc().year;
  if (val instanceof Temporal.Instant) return val.toZonedDateTimeISO("UTC").year;
  if (typeof val === "string") return parseInt(val.slice(0, 4), 10);
  if (val instanceof Date) return val.getUTCFullYear();
  if (typeof val === "object" && val !== null && "year" in (val as any)) {
    return (val as any).year as number;
  }
  return 0;
}

function epochSeconds(val: unknown): number {
  if (val instanceof RubyTime) return val.toF();
  if (val instanceof Temporal.Instant) return val.epochMilliseconds / 1000;
  if (val instanceof Date) return val.getTime() / 1000;
  return new Date(String(val)).getTime() / 1000;
}

function usec(instant: RubyTime): number {
  return instant.usec;
}

async function withRecordTimestamps(
  model: typeof Base,
  value: boolean,
  fn: () => Promise<void>,
): Promise<void> {
  const original = model.recordTimestamps;
  model.recordTimestamps = value;
  try {
    await fn();
  } finally {
    model.recordTimestamps = original;
  }
}

describe("InsertAllTest", () => {
  const { self, books } = fixtures(["authors", "books"]);

  beforeEach(() => {
    self()._originalDbWarningsAction = "ignore";
  });

  beforeAll(async () => {
    ReadonlyNameBook.attrReadonly("name");
    await Promise.all([
      Cart.loadSchema(),
      Category.loadSchema(),
      SpecialCategory.loadSchema(),
      Developer.loadSchema(),
      Ship.loadSchema(),
      Speedometer.loadSchema(),
    ]);
  });

  itIfSupports("insert_on_duplicate_skip", "insert", async () => {
    const id = 1_000_000;
    await assertDifference(
      () => Book.count(),
      +1,
      null,
      async () => {
        await Book.insert({ id, name: "Rework", author_id: 1 });
      },
    );

    await Book.upsert({ id, name: "Remote", author_id: 1 });
    expect(((await Book.find(id)) as any).name).toBe("Remote");
  });

  it("insert!", async () => {
    await assertDifference(
      () => Book.count(),
      1,
      null,
      async () => {
        await Book.insertBang({ name: "Rework", author_id: 1 });
      },
    );
  });

  itIfSupports(
    "insert_returning",
    "insert with type casting and serialize is consistent",
    async () => {
      const bookName = ["Array"];
      const createdBookId = ((await Book.createBang({ name: bookName })) as any).id;
      const insertResult = await Book.insertBang({ name: bookName }, { returning: ":id" });
      const insertedBookId = insertResult.toArray()[0]["id"];
      const createdBook = (await Book.findByBang({ id: createdBookId })) as any;
      const insertedBook = (await Book.findByBang({ id: insertedBookId })) as any;
      expect(createdBook.name).toEqual(insertedBook.name);
    },
  );

  it("insert all", async () => {
    await assertDifference(
      () => Book.count(),
      10,
      null,
      async () => {
        await Book.insertAllBang([
          { name: "Rework", author_id: 1 },
          { name: "Patterns of Enterprise Application Architecture", author_id: 1 },
          { name: "Design of Everyday Things", author_id: 1 },
          { name: "Practical Object-Oriented Design in Ruby", author_id: 1 },
          { name: "Clean Code", author_id: 1 },
          { name: "Ruby Under a Microscope", author_id: 1 },
          { name: "The Principles of Product Development Flow", author_id: 1 },
          { name: "Peopleware", author_id: 1 },
          { name: "About Face", author_id: 1 },
          { name: "Eloquent Ruby", author_id: 1 },
        ]);
      },
    );
  });

  itIfSupports("insert_on_duplicate_update", "insert all should handle empty arrays", async () => {
    assertEmpty(await Book.insertAll([]));
    assertEmpty(await Book.insertAllBang([]));
    assertEmpty(await Book.upsertAll([]));
  });

  it("insert all raises on duplicate records", async () => {
    await expect(
      Book.insertAllBang([
        { name: "Rework", author_id: 1 },
        { name: "Patterns of Enterprise Application Architecture", author_id: 1 },
        { name: "Agile Web Development with Rails", author_id: 1 },
      ]),
    ).rejects.toThrow(RecordNotUnique);
  });

  it("insert all returns ActiveRecord Result", async () => {
    const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }]);
    expect(result).toBeInstanceOf(Result);
  });

  itIfSupports(
    "insert_returning",
    "insert all returns primary key if returning is supported",
    async () => {
      const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }]);
      expect(result.columns).toEqual(["id"]);
    },
  );

  itIfSupports("insert_returning", "insert all returns nothing if returning is empty", async () => {
    const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }], {
      returning: [],
    });
    expect(result.columns).toEqual([]);
  });

  itIfSupports("insert_returning", "insert all returns nothing if returning is false", async () => {
    const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }], {
      returning: false,
    });
    expect(result.columns).toEqual([]);
  });

  itIfSupports("insert_returning", "insert all returns requested fields", async () => {
    const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }], {
      returning: [":id", ":name"],
    });
    expect(result.pluck("name")).toEqual(["Rework"]);
  });

  itIfSupports("insert_returning", "insert all returns requested sql fields", async () => {
    const { sql } = await import("@blazetrails/arel");
    const result = await Book.insertAllBang([{ name: "Rework", author_id: 1 }], {
      returning: sql("UPPER(name) as name"),
    });
    expect(result.pluck("name")).toEqual(["REWORK"]);
  });

  itIfSupports("insert_on_duplicate_skip", "insert all can skip duplicate records", async () => {
    await assertNoDifference(
      () => Book.count(),
      null,
      async () => {
        await Book.insertAll([{ id: 1, name: "Agile Web Development with Rails" }]);
      },
    );
  });

  itIfSupports.skipIf(adapterType !== "mysql")(
    "insert_on_duplicate_skip",
    "insert all generates correct sql",
    async () => {
      await self().assertQueriesMatch(/ON DUPLICATE KEY UPDATE/, {}, async () => {
        await Book.insertAll([{ id: 1, name: "Agile Web Development with Rails" }]);
      });
    },
  );

  itIfSupports.skipIf(adapterType !== "mysql")(
    "insert_on_duplicate_skip",
    "insert all succeeds when passed no attributes",
    async () => {
      await expect(Book.insertAll([{}])).resolves.not.toThrow();
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert all with skip duplicates and autonumber id not given",
    async () => {
      await assertDifference(
        () => Book.count(),
        1,
        null,
        async () => {
          await Book.insertAll([
            { author_id: 8, name: "Refactoring" },
            { author_id: 8, name: "Refactoring" },
          ]);
        },
      );
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert all with skip duplicates and autonumber id given",
    async () => {
      await assertDifference(
        () => Book.count(),
        1,
        null,
        async () => {
          await Book.insertAll([
            { id: 200, author_id: 8, name: "Refactoring" },
            { id: 201, author_id: 8, name: "Refactoring" },
          ]);
        },
      );
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert all only applies last value when given duplicate identifiers",
    async () => {
      await Book.insertAll([
        { id: 111, name: "expected_new_name" },
        { id: 111, name: "unexpected_new_name" },
      ]);
      expect(((await Book.find(111)) as Book).name).toBe("expected_new_name");
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "skip duplicates strategy does not secretly upsert",
    async () => {
      const book = await Book.create({ format: "EXPECTED", author_id: 8, name: "Refactoring" });
      await assertNoDifference(
        () => Book.count(),
        null,
        async () => {
          await Book.insertAll([{ format: "UNEXPECTED", author_id: 8, name: "Refactoring" }]);
        },
      );

      await book.reload();
      expect(book.format).toBe("EXPECTED");
    },
  );

  itIfSupports.skipIf(!adapterSupports("insert_on_duplicate_skip"))(
    "insert_conflict_target",
    "insert all will raise if duplicates are skipped only for a certain conflict target",
    async () => {
      await expect(
        Book.insertAll([{ id: 1, name: "Agile Web Development with Rails" }], {
          uniqueBy: "index_books_on_author_id_and_name",
        }),
      ).rejects.toThrow(RecordNotUnique);
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all and upsert all with index finding options",
    async () => {
      await assertDifference(
        () => Book.count(),
        +4,
        null,
        async () => {
          await Book.insertAll([{ name: "Rework", author_id: 1 }], { uniqueBy: "isbn" });
          await Book.insertAll([{ name: "Remote", author_id: 1 }], {
            uniqueBy: ["author_id", "name"],
          });
          await Book.insertAll([{ name: "Renote", author_id: 1 }], {
            uniqueBy: "index_books_on_isbn",
          });
          await Book.insertAll([{ name: "Recoat", author_id: 1 }], { uniqueBy: "id" });
        },
      );

      await expect(
        Book.upsertAll([{ name: "Rework", author_id: 1 }], { uniqueBy: "isbn" }),
      ).rejects.toThrow(RecordNotUnique);
    },
  );

  itIfSupports.skipIf(!adapterSupports("expression_index"))(
    "insert_conflict_target",
    "insert all and upsert all with expression index",
    async () => {
      const book = await Book.create({ external_id: "abc" });
      await assertNoDifference(
        () => Book.count(),
        null,
        async () => {
          await Book.insertAll([{ external_id: "ABC" }], {
            uniqueBy: "index_books_on_lower_external_id",
          });
        },
      );

      await Book.upsertAll([{ external_id: "Abc" }], {
        uniqueBy: "index_books_on_lower_external_id",
      });
      await book.reload();
      expect(book.external_id).toBe("Abc");
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all and upsert all raises when index is missing",
    async () => {
      for (const missingOrNonUniqueBy of ["cats", ["author_id", "isbn"], "author_id"] as const) {
        let error = await assertRaises([ArgumentError], {}, () =>
          Book.insertAll([{ name: "Rework", author_id: 1 }], {
            uniqueBy: missingOrNonUniqueBy as any,
          }),
        );
        expect(error.message).toMatch("No unique index");

        error = await assertRaises([ArgumentError], {}, () =>
          Book.upsertAll([{ name: "Rework", author_id: 1 }], {
            uniqueBy: missingOrNonUniqueBy as any,
          }),
        );
        expect(error.message).toMatch("No unique index");
      }
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all and upsert all finds index with inverted unique by columns",
    async () => {
      const columns = ["author_id", "name"];
      expect(await (await Base.leaseConnection()).indexExists("books", columns)).toBeTruthy();

      await assertDifference(
        () => Book.count(),
        +2,
        null,
        async () => {
          await Book.insertAll([{ name: "Remote", author_id: 1 }], {
            uniqueBy: [...columns].reverse(),
          });
          await Book.upsertAll([{ name: "Rework", author_id: 1 }], {
            uniqueBy: [...columns].reverse(),
          });
        },
      );
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all and upsert all works with composite primary keys when unique by is provided",
    async () => {
      await assertDifference(
        () => Cart.count(),
        2,
        null,
        async () => {
          await Cart.insertAll([{ id: 1, shop_id: 1, title: "My cart" }], {
            uniqueBy: ["shop_id", "id"],
          });

          await Cart.upsertAll([{ id: 3, shop_id: 2, title: "My other cart" }], {
            uniqueBy: ["shop_id", "id"],
          });
        },
      );
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all bang does not require unique index",
    async () => {
      await assertDifference(
        () => Cart.count(),
        +1,
        null,
        async () => {
          await Cart.insertAllBang([{ id: 2, shop_id: 1, title: "My cart" }]);
        },
      );
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all and upsert all raises when no unique index found for composite primary key",
    async () => {
      let error = await assertRaises([ArgumentError], {}, () =>
        Cart.insertAll([{ id: 2, shop_id: 1, title: "My cart" }]),
      );
      expect(error.message).toMatch("No unique index found for id");

      error = await assertRaises([ArgumentError], {}, () =>
        Cart.upsertAll([{ id: 2, shop_id: 1, title: "My cart" }]),
      );
      expect(error.message).toMatch("No unique index found for id");
    },
  );

  itIfSupports.skipIf(adapterSupports("insert_conflict_target"))(
    "insert_on_duplicate_skip",
    "insert all and upsert all works with composite primary keys when unique by is not provided",
    async () => {
      await assertDifference(
        () => Cart.count(),
        3,
        null,
        async () => {
          await Cart.insertAll([{ id: 1, shop_id: 1, title: "My cart" }]);
          await Cart.insertAllBang([{ id: 2, shop_id: 1, title: "My cart 2" }]);
          await Cart.upsertAll([{ id: 3, shop_id: 2, title: "My other cart" }]);
        },
      );
    },
  );

  itIfSupports("insert_conflict_target", "insert logs message including model name", async () => {
    await captureLogOutput(async (output) => {
      await Book.insert({ name: "Rework", author_id: 1 });
      expect(output.string()).toMatch("Book Insert");
    });
  });

  itIfSupports(
    "insert_conflict_target",
    "insert logs message including model name from anonymous class",
    async () => {
      const anonymousBookKlass = class extends Book {
        static override get name(): string {
          return "AnonymousBook";
        }
      };

      await captureLogOutput(async (output) => {
        await anonymousBookKlass.insert({ name: "Rework", author_id: 1 });
        expect(output.string()).toMatch("AnonymousBook Insert");
      });
    },
  );

  itIfSupports(
    "insert_conflict_target",
    "insert all logs message including model name",
    async () => {
      await captureLogOutput(async (output) => {
        await Book.insertAll([
          { name: "Remote", author_id: 1 },
          { name: "Renote", author_id: 1 },
        ]);
        expect(output.string()).toMatch("Book Bulk Insert");
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "insert all and upsert all with aliased attributes",
    async () => {
      if (supportsInsertReturning) {
        await assertDifference(
          () => Book.count(),
          1,
          null,
          async () => {
            const result = await Book.insertAll([{ title: "Remote", author_id: 1 }], {
              returning: ":title",
            });
            expect(result.columns).toContain("title");
          },
        );
      }

      await Book.upsertAll([{ id: 101, title: "Perelandra", author_id: 7, isbn: "1974522598" }]);
      await Book.upsertAll([{ id: 101, title: "Perelandra 2", author_id: 6, isbn: "111111" }], {
        updateOnly: ["title", "isbn"],
      });

      const book = (await Book.find(101)) as any;
      expect(book.title).toBe("Perelandra 2");
      expect(book.isbn).toBe("111111");
      expect(book.author_id).toBe(7);
    },
  );

  itIfSupports("insert_on_duplicate_update", "insert all and upsert all with sti", async () => {
    await assertDifference(
      () => Category.count(),
      2,
      null,
      async () => {
        await SpecialCategory.insertAll([{ name: "First" }, { name: "Second", type: null }]);
      },
    );

    const [first, second] = (await Category.last(2)) as any[];
    expect(first.type).toBe("SpecialCategory");
    expect(second.type).toBeNull();

    await SpecialCategory.upsertAll([
      { id: 103, name: "First" },
      { id: 104, name: "Second", type: null },
    ]);

    const category3 = (await Category.find(103)) as any;
    expect(category3.type).toBe("SpecialCategory");

    const category4 = (await Category.find(104)) as any;
    expect(category4.type).toBeNull();
  });

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert logs message including model name",
    async () => {
      await captureLogOutput(async (output) => {
        await Book.upsert({ name: "Remote", author_id: 1 });
        expect(output.string()).toMatch("Book Upsert");
      });
    },
  );

  itIfSupports.skipIf(inMemoryDb())(
    "insert_on_duplicate_update",
    "upsert and db warnings",
    async () => {
      try {
        await self().withDbWarningsAction("raise", undefined, async () => {
          await expect(
            Book.upsert({ id: 1001, name: "Remote", author_id: 1 }),
          ).resolves.not.toThrow();
        });
      } finally {
        await Book.delete(1001);
      }
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all logs message including model name",
    async () => {
      await captureLogOutput(async (output) => {
        await Book.upsertAll([
          { name: "Remote", author_id: 1 },
          { name: "Renote", author_id: 1 },
        ]);
        expect(output.string()).toMatch("Book Bulk Upsert");
      });
    },
  );

  itIfSupports("insert_on_duplicate_update", "upsert all updates existing records", async () => {
    const newName = "Agile Web Development with Rails, 4th Edition";
    await Book.upsertAll([{ id: 1, name: newName }]);
    expect(((await Book.find(1)) as Book).name).toBe(newName);
  });

  itIfSupports(
    "insert_conflict_target",
    "upsert all updates existing record by primary key",
    async () => {
      await Book.upsertAll([{ id: 1, name: "New edition" }], { uniqueBy: "id" });
      expect(((await Book.find(1)) as Book).name).toBe("New edition");
    },
  );

  it("upsert all implicitly sets primary keys when nil", async () => {
    await assertDifference(
      () => Book.count(),
      2,
      null,
      async () => {
        await Book.upsertAll([
          { id: 1, name: "New edition" },
          { id: null, name: "New edition 2" },
          { id: null, name: "New edition 3" },
        ]);
      },
    );

    expect(((await Book.find(1)) as Book).name).toBe("New edition");
  });

  it("insert all implicitly sets primary keys when nil", async () => {
    await assertDifference(
      () => Book.count(),
      1,
      null,
      async () => {
        await Book.insertAll([{ id: null, name: "New edition" }]);
      },
    );
  });

  itIfSupports.skipIf(adapterType === "postgres")(
    "insert_on_duplicate_update",
    "upsert all only applies last value when given duplicate identifiers",
    async () => {
      await Book.createBang({ id: 112, name: "original_name" });

      await Book.upsertAll([
        { id: 112, name: "unexpected_new_name" },
        { id: 112, name: "expected_new_name" },
      ]);
      expect(((await Book.find(112)) as Book).name).toBe("expected_new_name");
    },
  );

  itIfSupports.skipIf(adapterSupports("insert_conflict_target"))(
    "insert_on_duplicate_update",
    "upsert all does notupdates existing record by when there is no key",
    async () => {
      await Speedometer.create({ speedometer_id: "s3", name: "Very fast" });
      await Speedometer.upsertAll([{ speedometer_id: "s3", name: "New Speedometer" }]);
      expect(((await Speedometer.find("s3")) as any).name).toBe("Very fast");
    },
  );

  itIfSupports.skipIf(!adapterSupports("insert_on_duplicate_update"))(
    "insert_conflict_target",
    "upsert all updates existing record by configured primary key fails when database supports insert conflict target",
    async () => {
      const error = await assertRaises([ArgumentError], {}, () =>
        Speedometer.upsertAll([{ speedometer_id: "s1", name: "New Speedometer" }]),
      );
      expect(error.message).toMatch("No unique index found for speedometer_id");
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not update readonly attributes",
    async () => {
      const newName = "Agile Web Development with Rails, 4th Edition";
      await ReadonlyNameBook.upsertAll([{ id: 1, name: newName }]);
      expect(((await Book.find(1)) as Book).name).not.toBe(newName);
    },
  );

  itIfSupports.skipIf(!adapterSupports("insert_on_duplicate_update"))(
    "insert_conflict_target",
    "upsert all does not update primary keys",
    async () => {
      await Book.upsertAll([{ id: 101, name: "Perelandra", author_id: 7 }]);
      await Book.upsertAll([{ id: 103, name: "Perelandra", author_id: 7, isbn: "1974522598" }], {
        uniqueBy: "index_books_on_author_id_and_name",
      });

      const book = (await Book.findBy({ name: "Perelandra" })) as any;
      expect(Number(book.id)).toBe(101);
      expect(book.isbn).toBe("1974522598");
    },
  );

  it("upsert all passing both on duplicate and update only will raise an error", async () => {
    const { sql } = await import("@blazetrails/arel");
    await expect(
      Book.upsertAll([{ id: 101, name: "Perelandra", author_id: 7, isbn: "1974522598" }], {
        onDuplicate: sql("NAME=values(name)"),
        updateOnly: "name",
      }),
    ).rejects.toThrow(ArgumentError);
  });

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all only updates the column provided via update only",
    async () => {
      await Book.upsertAll([{ id: 101, name: "Perelandra", author_id: 7, isbn: "1974522598" }]);
      await Book.upsertAll([{ id: 101, name: "Perelandra 2", author_id: 7, isbn: "111111" }], {
        updateOnly: "name",
      });
      const book = (await Book.find(101)) as any;
      expect(book.name).toBe("Perelandra 2");
      expect(book.isbn).toBe("1974522598");
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all only updates the list of columns provided via update only",
    async () => {
      await Book.upsertAll([{ id: 101, name: "Perelandra", author_id: 7, isbn: "1974522598" }]);
      await Book.upsertAll([{ id: 101, name: "Perelandra 2", author_id: 6, isbn: "111111" }], {
        updateOnly: ["name", "isbn"],
      });
      const book = (await Book.find(101)) as any;
      expect(book.name).toBe("Perelandra 2");
      expect(book.isbn).toBe("111111");
      expect(book.author_id).toBe(7);
    },
  );

  itIfSupports.skipIf(
    !adapterSupports("insert_conflict_target") || !adapterSupports("partial_index"),
  )(
    "insert_on_duplicate_update",
    "upsert all does not perform an upsert if a partial index doesnt apply",
    async () => {
      await Book.upsertAll([
        {
          name: "Out of the Silent Planet",
          author_id: 7,
          isbn: "1974522598",
          published_on: RubyTime.utc(1938, 4, 1),
        },
      ]);
      await Book.upsertAll([{ name: "Perelandra", author_id: 7, isbn: "1974522598" }], {
        uniqueBy: "index_books_on_isbn",
      });

      const names = ((await Book.where({ isbn: "1974522598" })) as any[]).map((b) => b.name).sort();
      expect(names).toEqual(["Out of the Silent Planet", "Perelandra"]);
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not touch updated at when values do not change",
    async () => {
      const updatedAt = RubyTime.utc(2018, 1, 1);
      await Book.insertAll(
        [
          {
            id: 101,
            name: "Out of the Silent Planet",
            published_on: "1938-04-01",
            updated_at: updatedAt,
          },
        ],
        { recordTimestamps: false },
      );
      await Book.upsertAll([
        { id: 101, name: "Out of the Silent Planet", published_on: "1938-04-01" },
      ]);
      assertInDelta(
        epochSeconds(updatedAt),
        epochSeconds(((await Book.find(101)) as any).updated_at),
        1,
      );
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all touches updated at and updated on when values change",
    async () => {
      const old = RubyTime.utc(2018, 1, 1);
      await Book.insertAll(
        [
          {
            id: 101,
            name: "Out of the Silent Planet",
            published_on: "1938-04-01",
            updated_at: old,
            updated_on: "2018-01-01",
          },
        ],
        { recordTimestamps: false },
      );
      await Book.upsertAll([
        { id: 101, name: "Out of the Silent Planet", published_on: "1938-04-08" },
      ]);
      const year = new Date().getUTCFullYear();
      expect(getYear(((await Book.find(101)) as any).updated_at)).toBe(year);
      expect(getYear(((await Book.find(101)) as any).updated_on)).toBe(year);
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all respects updated at precision when touched implicitly",
    async () => {
      await Book.insertAll(
        [
          {
            id: 101,
            name: "Out of the Silent Planet",
            published_on: "1938-04-01",
            updated_at: RubyTime.utc(2018, 1, 1),
          },
        ],
        { recordTimestamps: false },
      );
      let hasSubsecond = false;
      for (let i = 1; i <= 100 && !hasSubsecond; i++) {
        await Book.upsertAll([{ id: 101, name: `Out of the Silent Planet (Edition ${i})` }]);
        const ua = ((await Book.find(101)) as any).updated_at as RubyTime | null;
        if (ua) hasSubsecond = usec(ua) > 0;
      }
      expect(hasSubsecond).toBeTruthy();
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all uses given updated at over implicit updated at",
    async () => {
      const updatedAt = RubyTime.utc(2025, 1, 1);
      await Book.insertAll(
        [
          {
            id: 101,
            name: "Out of the Silent Planet",
            published_on: "1938-04-01",
            updated_at: RubyTime.utc(2018, 1, 1),
          },
        ],
        { recordTimestamps: false },
      );
      await Book.upsertAll([
        {
          id: 101,
          name: "Out of the Silent Planet",
          published_on: "1938-04-08",
          updated_at: updatedAt,
        },
      ]);
      assertInDelta(
        epochSeconds(updatedAt),
        epochSeconds(((await Book.find(101)) as any).updated_at),
        1,
      );
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all uses given updated on over implicit updated on",
    async () => {
      await Book.insertAll(
        [
          {
            id: 101,
            name: "Out of the Silent Planet",
            published_on: "1938-04-01",
            updated_on: "2018-01-01",
          },
        ],
        { recordTimestamps: false },
      );
      await Book.upsertAll([
        {
          id: 101,
          name: "Out of the Silent Planet",
          published_on: "1938-04-08",
          updated_on: "2025-06-01",
        },
      ]);
      expect(getYear(((await Book.find(101)) as any).updated_on)).toBe(2025);
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all implicitly sets timestamps on create when model record timestamps is true",
    async () => {
      await withRecordTimestamps(Ship, true, async () => {
        await Ship.upsertAll([{ id: 101, name: "RSS Boaty McBoatface" }]);
        const ship = (await Ship.find(101)) as any;
        const year = new Date().getUTCFullYear();
        expect(getYear(ship.created_at)).toBe(year);
        expect(getYear(ship.created_on)).toBe(year);
        expect(getYear(ship.updated_at)).toBe(year);
        expect(getYear(ship.updated_on)).toBe(year);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not implicitly set timestamps on create when model record timestamps is true but overridden",
    async () => {
      await withRecordTimestamps(Ship, true, async () => {
        await Ship.upsertAll([{ id: 101, name: "RSS Boaty McBoatface" }], {
          recordTimestamps: false,
        });
        const ship = (await Ship.find(101)) as any;
        expect(ship.created_at).toBeNull();
        expect(ship.created_on).toBeNull();
        expect(ship.updated_at).toBeNull();
        expect(ship.updated_on).toBeNull();
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not implicitly set timestamps on create when model record timestamps is false",
    async () => {
      await withRecordTimestamps(Ship, false, async () => {
        await Ship.upsertAll([{ id: 101, name: "RSS Boaty McBoatface" }]);
        const ship = (await Ship.find(101)) as any;
        expect(ship.created_at).toBeNull();
        expect(ship.created_on).toBeNull();
        expect(ship.updated_at).toBeNull();
        expect(ship.updated_on).toBeNull();
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all implicitly sets timestamps on create when model record timestamps is false but overridden",
    async () => {
      await withRecordTimestamps(Ship, false, async () => {
        await Ship.upsertAll([{ id: 101, name: "RSS Boaty McBoatface" }], {
          recordTimestamps: true,
        });
        const ship = (await Ship.find(101)) as any;
        const year = new Date().getUTCFullYear();
        expect(getYear(ship.created_at)).toBe(year);
        expect(getYear(ship.created_on)).toBe(year);
        expect(getYear(ship.updated_at)).toBe(year);
        expect(getYear(ship.updated_on)).toBe(year);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all respects created at precision when touched implicitly",
    async () => {
      let hasSubsecond = false;
      await withRecordTimestamps(Ship, true, async () => {
        for (let i = 1; i <= 100 && !hasSubsecond; i++) {
          await Ship.upsertAll([{ id: 200 + i, name: "Boaty" }]);
          const ca = ((await Ship.find(200 + i)) as any).created_at as RubyTime | null;
          if (ca) hasSubsecond = usec(ca) > 0;
        }
      });
      expect(hasSubsecond).toBeTruthy();
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all implicitly sets timestamps on update when model record timestamps is true",
    async () => {
      await withRecordTimestamps(Ship, true, async () => {
        const seed = RubyTime.utc(2016, 4, 17);
        await Ship.insertAll(
          [{ id: 101, name: "RSS Boaty McBoatface", created_at: seed, created_on: "2016-04-17" }],
          { recordTimestamps: false },
        );
        await Ship.upsertAll([{ id: 101, name: "RSS Sir David Attenborough" }]);
        const ship = (await Ship.find(101)) as any;
        const year = new Date().getUTCFullYear();
        expect(getYear(ship.created_at)).toBe(2016);
        expect(getYear(ship.created_on)).toBe(2016);
        expect(getYear(ship.updated_at)).toBe(year);
        expect(getYear(ship.updated_on)).toBe(year);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not implicitly set timestamps on update when model record timestamps is true but overridden",
    async () => {
      await withRecordTimestamps(Ship, true, async () => {
        const seed = RubyTime.utc(2016, 4, 17);
        await Ship.insertAll(
          [
            {
              id: 101,
              name: "RSS Boaty McBoatface",
              created_at: seed,
              created_on: "2016-04-17",
              updated_at: seed,
              updated_on: "2016-04-17",
            },
          ],
          { recordTimestamps: false },
        );
        await Ship.upsertAll([{ id: 101, name: "RSS Sir David Attenborough" }], {
          recordTimestamps: false,
        });
        const ship = (await Ship.find(101)) as any;
        expect(getYear(ship.created_at)).toBe(2016);
        expect(getYear(ship.created_on)).toBe(2016);
        expect(getYear(ship.updated_at)).toBe(2016);
        expect(getYear(ship.updated_on)).toBe(2016);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all does not implicitly set timestamps on update when model record timestamps is false",
    async () => {
      await withRecordTimestamps(Ship, false, async () => {
        await Ship.insertAll([{ id: 101, name: "RSS Boaty McBoatface" }], {
          recordTimestamps: false,
        });
        await Ship.upsertAll([{ id: 101, name: "RSS Sir David Attenborough" }]);
        const ship = (await Ship.find(101)) as any;
        expect(ship.created_at).toBeNull();
        expect(ship.created_on).toBeNull();
        expect(ship.updated_at).toBeNull();
        expect(ship.updated_on).toBeNull();
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all implicitly sets timestamps on update when model record timestamps is false but overridden",
    async () => {
      await withRecordTimestamps(Ship, false, async () => {
        await Ship.insertAll([{ id: 101, name: "RSS Boaty McBoatface" }], {
          recordTimestamps: false,
        });
        await Ship.upsertAll([{ id: 101, name: "RSS Sir David Attenborough" }], {
          recordTimestamps: true,
        });
        const ship = (await Ship.find(101)) as any;
        expect(ship.created_at).toBeNull();
        expect(ship.created_on).toBeNull();
        expect(getYear(ship.updated_at)).toBe(new Date().getUTCFullYear());
        expect(getYear(ship.updated_on)).toBe(new Date().getUTCFullYear());
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all implicitly sets timestamps even when columns are aliased",
    async () => {
      await Developer.upsertAll([{ id: 101, name: "Alice" }]);
      const alice = (await Developer.find(101)) as any;

      expect(alice.created_at).not.toBeNull();
      expect(alice.created_on).not.toBeNull();
      expect(alice.updated_at).not.toBeNull();
      expect(alice.updated_on).not.toBeNull();

      await alice.updateBang({
        created_at: null,
        created_on: null,
        updated_at: null,
        updated_on: null,
      });

      await Developer.upsertAll([{ id: alice.id, name: alice.name, salary: alice.salary * 2 }]);
      await alice.reload();

      expect(alice.created_at).toBeNull();
      expect(alice.created_on).toBeNull();
      expect(alice.updated_at).not.toBeNull();
      expect(alice.updated_on).not.toBeNull();
    },
  );

  it("insert all raises on unknown attribute", async () => {
    await expect(Book.insertAllBang([{ unknown_attribute: "Test" }])).rejects.toThrow(
      UnknownAttributeError,
    );
  });

  itIfSupports(
    "insert_conflict_target,insert_on_duplicate_update,partitioned_indexes",
    "upsert all works with partitioned indexes",
    async () => {
      const today = Temporal.Now.plainDateISO();
      const oneDayAgo = today.subtract({ days: 1 });
      const twoDaysAgo = today.subtract({ days: 2 });
      const threeDaysAgo = today.subtract({ days: 3 });

      await Measurement.upsertAll(
        [
          { city_id: "1", logdate: oneDayAgo, peaktemp: 1, unitsales: 1 },
          { city_id: "2", logdate: twoDaysAgo, peaktemp: 2, unitsales: 2 },
          { city_id: "2", logdate: threeDaysAgo, peaktemp: 0, unitsales: 0 },
        ],
        { uniqueBy: ["logdate", "city_id"] },
      );

      const torontoRows = (
        await Measurement.where({ city_id: 1 }).pluck("logdate", "peaktemp", "unitsales")
      ).map((r: any) => [String(r[0]), r[1], r[2]]);
      expect(torontoRows).toEqual([[oneDayAgo.toString(), 1, 1]]);

      const concepcionRows = (
        await Measurement.where({ city_id: 2 }).pluck("logdate", "peaktemp", "unitsales")
      ).map((r: any) => [String(r[0]), r[1], r[2]]);
      expect(concepcionRows).toEqual([
        [twoDaysAgo.toString(), 2, 2],
        [threeDaysAgo.toString(), 0, 0],
      ]);
    },
  );

  it("insert all with enum values", async () => {
    await Book.insertAllBang([
      { status: "published", isbn: "1234566", name: "Rework", author_id: 1 },
      { status: "proposed", isbn: "1234567", name: "Remote", author_id: 2 },
    ]);
    const statuses = (await Book.where({ isbn: ["1234566", "1234567"] }).order("id")).map(
      (b: any) => b.status,
    );
    expect(statuses).toEqual(["published", "proposed"]);
  });

  it("insert all on relation", async () => {
    const author = await Author.create({ name: "Jimmy" });
    await assertDifference(
      () => (author as any).books.count() as Promise<number>,
      1,
      null,
      async () => {
        await (author as any).books.insertAllBang([{ name: "My little book", isbn: "1974522598" }]);
      },
    );
  });

  it("insert all on relation precedence", async () => {
    const author = await Author.create({ name: "Jimmy" });
    const secondAuthor = await Author.create({ name: "Bob" });
    await assertDifference(
      () => (author as any).books.count() as Promise<number>,
      1,
      null,
      async () => {
        await (author as any).books.insertAllBang([
          { name: "My little book", isbn: "1974522598", author_id: (secondAuthor as any).id },
        ]);
      },
    );
  });

  it("insert all create with", async () => {
    await assertDifference(
      () => Book.where({ format: "X" }).count(),
      2,
      null,
      async () => {
        await Book.createWith({ format: "X" }).insertAllBang([{ name: "A" }, { name: "B" }]);
      },
    );
  });

  it("insert all has many through", async () => {
    const book = (await Book.first()) as any;
    await expect(book.subscribers.insertAllBang([{ nick: "Jimmy" }])).rejects.toThrow(
      ArgumentError,
    );
  });

  itIfSupports("insert_on_duplicate_update", "upsert all on relation", async () => {
    const author = await Author.create({ name: "Jimmy" });
    await assertDifference(
      () => (author as any).books.count() as Promise<number>,
      1,
      null,
      async () => {
        await (author as any).books.upsertAll([{ name: "My little book", isbn: "1974522598" }]);
      },
    );
  });

  itIfSupports("insert_on_duplicate_update", "upsert all on relation precedence", async () => {
    const author = await Author.create({ name: "Jimmy" });
    const secondAuthor = await Author.create({ name: "Bob" });
    await assertDifference(
      () => (author as any).books.count() as Promise<number>,
      1,
      null,
      async () => {
        await (author as any).books.upsertAll([
          { name: "My little book", isbn: "1974522598", author_id: (secondAuthor as any).id },
        ]);
      },
    );
  });

  itIfSupports("insert_on_duplicate_update", "upsert all create with", async () => {
    await assertDifference(
      () => Book.where({ format: "X" }).count(),
      2,
      null,
      async () => {
        await Book.createWith({ format: "X" }).upsertAll([{ name: "A" }, { name: "B" }]);
      },
    );
  });

  itIfSupports("insert_on_duplicate_update", "upsert all has many through", async () => {
    const book = (await Book.first()) as any;
    await expect(book.subscribers.upsertAll([{ nick: "Jimmy" }])).rejects.toThrow(ArgumentError);
  });

  itIfSupports("insert_on_duplicate_update", "upsert all updates using provided sql", async () => {
    const { sql } = await import("@blazetrails/arel");
    const operator = adapterType === "sqlite" ? "MAX" : "GREATEST";
    await Book.upsertAll(
      [
        { id: 1, status: 1 },
        { id: 2, status: 1 },
      ],
      {
        onDuplicate: sql(`status = ${operator}(books.status, 1)`),
      },
    );
    expect(((await Book.find(1)) as any).status).toBe("published");
    expect(((await Book.find(2)) as any).status).toBe("written");
  });

  itIfSupports.skipIf(adapterType !== "mysql")(
    "insert_on_duplicate_update",
    "upsert all updates using values function on duplicate raw sql",
    async () => {
      const { sql } = await import("@blazetrails/arel");
      const b1 = await Book.create({ name: "Name" });
      const b2 = await Book.create({ name: null as any });
      await Book.upsertAll(
        [
          { id: (b1 as any).id, name: "No Name" },
          { id: (b2 as any).id, name: "No Name" },
        ],
        { onDuplicate: sql("name = IFNULL(name, values(name))") },
      );
      expect(((await Book.find((b1 as any).id)) as any).name).toBe("Name");
      expect(((await Book.find((b2 as any).id)) as any).name).toBe("No Name");
    },
  );

  itIfSupports(
    "insert_conflict_target,insert_on_duplicate_update",
    "upsert all updates using provided sql and unique by",
    async () => {
      const { sql } = await import("@blazetrails/arel");
      const book = (await Book.find(2)) as any;
      expect(book.status).toBe("proposed");

      await Book.upsertAll([{ name: book.name, author_id: book.author_id }], {
        uniqueBy: ["name", "author_id"],
        onDuplicate: sql("status = 2"),
      });
      expect(((await Book.find(2)) as any).status).toBe("published");
    },
  );

  itIfSupports.skipIf(!adapterSupports("insert_conflict_target"))(
    "insert_on_duplicate_update",
    "upsert all does nothing with on duplicate skip",
    async () => {
      const book = books("rfr") as Book;
      expect(book.status).toBe("proposed");

      await Book.upsertAll([{ name: book.name, author_id: book.author_id, status: "published" }], {
        uniqueBy: ["name", "author_id"],
        onDuplicate: ":skip",
      });
      expect((await book.reload()).status).toBe("proposed");
    },
  );

  it.skipIf(adapterSupports("insert_conflict_target"))(
    "upsert all with unique by fails cleanly for adapters not supporting insert conflict target",
    async () => {
      const connection = await Base.leaseConnection();
      const error = await assertRaises([ArgumentError], {}, () =>
        Book.upsertAll([{ name: "Rework", author_id: 1 }], { uniqueBy: "isbn" }),
      );
      expect(error.message).toMatch(`${connection.constructor.name} does not support :unique_by`);
    },
  );

  it.skipIf(adapterType !== "mysql")("insert all when table name contains database", async () => {
    const databaseName = Book.connectionDbConfig().database;
    Book.tableName = `${databaseName}.books`;

    try {
      await expect(Book.insertAllBang([{ name: "Rework", author_id: 1 }])).resolves.not.toThrow();
    } finally {
      Book.tableName = "books";
    }
  });

  async function captureLogOutput(block: (output: StringIO) => Promise<void>): Promise<void> {
    const output = new StringIO();
    const oldLogger = Base.logger;
    Base.logger = new Logger(output);

    try {
      await block(output);
    } finally {
      Base.logger = oldLogger;
    }
  }

  it("insert all resets relation", async () => {
    const auditLogs = (await Developer.createBang({ name: "Alice" })).auditLogs;
    await auditLogs.load();

    await assertChanges(
      () => auditLogs.isLoaded,
      null,
      { from: true, to: false },
      async () => {
        await auditLogs.insertAllBang([{ message: "event" }]);
      },
    );
  });

  itIfSupports("insert_on_duplicate_update", "upsert all resets relation", async () => {
    const auditLogs = (await Developer.createBang({ name: "Alice" })).auditLogs;
    await auditLogs.load();

    await assertChanges(
      () => auditLogs.isLoaded,
      null,
      { from: true, to: false },
      async () => {
        await auditLogs.upsertAll([{ id: 1, message: "event" }]);
      },
    );
  });

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert all with unpersisted records triggers deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });
      author.books.build({ title: "Unpersisted Book" });

      await assertDeprecated(deprecator(), async () => {
        await author.books.insert({ title: "New Book" });
      });

      await author.books.load();
      expect(await author.books.pluck("title")).toContain("Unpersisted Book");
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert all without unpersisted records has no deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });

      await assertNotDeprecated(deprecator(), async () => {
        await author.books.insertAll([{ title: "New Book" }]);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert with unpersisted records triggers deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });
      author.books.build({ title: "Unpersisted Book" });

      await assertDeprecated(deprecator(), async () => {
        await author.books.insert({ title: "New Book" });
      });

      await author.books.load();
      expect(await author.books.pluck("title")).toContain("Unpersisted Book");
    },
  );

  itIfSupports(
    "insert_on_duplicate_skip",
    "insert without unpersisted records has no deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });

      await assertNotDeprecated(deprecator(), async () => {
        await author.books.insert({ title: "New Book" });
      });
    },
  );

  it("insert all bang with unpersisted record triggers deprecation", async () => {
    const author = await Author.create({ name: "Rafael" });
    author.books.build({ title: "Unpersisted Book" });

    await assertDeprecated(deprecator(), async () => {
      await author.books.insertAllBang([{ title: "New Book" }]);
    });

    await author.books.load();
    expect(await author.books.pluck("title")).toContain("Unpersisted Book");
  });

  it("insert all bang without unpersisted records has no deprecation", async () => {
    const author = await Author.create({ name: "Rafael" });

    await assertNotDeprecated(deprecator(), async () => {
      await author.books.insertAllBang([{ title: "New Book" }]);
    });
  });

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all with unpersisted record triggers deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });
      author.books.build({ title: "Unpersisted Book" });

      await assertDeprecated(deprecator(), async () => {
        await author.books.upsertAll([{ title: "New Book" }]);
      });

      await author.books.load();
      expect(await author.books.pluck("title")).toContain("Unpersisted Book");
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all without unpersisted records has no deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });

      await assertNotDeprecated(deprecator(), async () => {
        await author.books.upsertAll([{ title: "New Book" }]);
      });
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert with unpersisted record triggers deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });
      author.books.build({ title: "Unpersisted Book" });

      await assertDeprecated(deprecator(), async () => {
        await author.books.upsert({ title: "New Book" });
      });

      await author.books.load();
      expect(await author.books.pluck("title")).toContain("Unpersisted Book");
    },
  );

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert without unpersisted records has no deprecation",
    async () => {
      const author = await Author.create({ name: "Rafael" });

      await assertNotDeprecated(deprecator(), async () => {
        await author.books.upsert({ title: "New Book" });
      });
    },
  );
});
