import { Time as RubyTime } from "@blazetrails/date";
import { describe, it, expect, beforeAll } from "vitest";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { UnknownAttributeError, ValueType } from "@blazetrails/activemodel";
import { Builder } from "../../lib/insert-all.js";
import { fixtures } from "../support/use-fixtures.js";
import "../support/canonical-model-index.js";
import { Book } from "../models/book.js";
import { Ship } from "../models/ship.js";
import { Car } from "../models/car.js";
import { adapterType } from "../support/test-adapter.js";
import { Speedometer } from "../models/speedometer.js";
import { assertNoQueriesMatch } from "../../lib/testing/query-assertions.js";
import { adapterSupports, itIfSupports } from "../support/supports.js";
import type { Base } from "../../lib/base.js";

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

describe("InsertAll verify_attributes", () => {
  fixtures([]);

  it("accepts rows that differ only in explicitly-given timestamp columns", async () => {
    await withRecordTimestamps(Ship, true, async () => {
      const now = RubyTime.now();
      await expect(
        Ship.insertAll([
          { name: "RSS Boaty McBoatface", created_at: now, updated_at: now },
          { name: "RSS Sir David Attenborough" },
        ]),
      ).resolves.toBeDefined();

      const names = (await Ship.order("name")).map((s) => s.name);
      expect(names).toEqual(["RSS Boaty McBoatface", "RSS Sir David Attenborough"]);
    });
  });

  it("still rejects rows that differ in a non-timestamp column", async () => {
    await withRecordTimestamps(Ship, true, async () => {
      await expect(
        Ship.insertAll([{ name: "RSS Boaty McBoatface" }, { treasures_count: 3 }]),
      ).rejects.toThrow(/All objects being inserted must have the same keys/);
    });
  });
});

describe("InsertAll build_insert_sql raw alias syntax", () => {
  const { self } = fixtures([]);

  it.skipIf(adapterType !== "mysql")("selects the alias arm on MySQL >= 8.0.19", async () => {
    const connection = (await Ship.leaseConnection()) as unknown as {
      supportsInsertRawAliasSyntax(): Promise<boolean>;
    };
    const rawAlias = await connection.supportsInsertRawAliasSyntax();
    const expected = rawAlias
      ? /INSERT INTO .* AS `ships_values` ON DUPLICATE KEY UPDATE updated_at=\(CASE WHEN \(`ships`\.`name`<=>`ships_values`\.`name`\) THEN `ships`\.updated_at .*`name`=`ships_values`\.`name`/
      : /ON DUPLICATE KEY UPDATE updated_at=\(CASE WHEN \(`name`<=>VALUES\(`name`\)\).*`name`=VALUES\(`name`\)/;

    await withRecordTimestamps(Ship, true, async () => {
      await self().assertQueriesMatch(expected, { count: 1 }, async () => {
        await Ship.upsertAll([{ id: 1, name: "RSS Boaty McBoatface" }]);
      });
    });
  });
});

describe("InsertAll configure_on_duplicate_update_logic", () => {
  fixtures([]);

  itIfSupports(
    "insert_on_duplicate_update",
    "upsert all with an empty update only still updates the auto-generated columns",
    async () => {
      await Book.upsertAll([{ id: 101, name: "Perelandra", author_id: 7, isbn: "1974522598" }]);
      await Book.upsertAll([{ id: 101, name: "Perelandra 2", author_id: 7, isbn: "111111" }], {
        updateOnly: [],
      });
      const book = (await Book.find(101)) as unknown as { name: string; isbn: string };
      expect(book.name).toBe("Perelandra 2");
      expect(book.isbn).toBe("111111");
    },
  );
});

describe("InsertAll::Builder format_columns", () => {
  const builder = Object.create(Builder.prototype) as Builder;
  (builder as unknown as { connection: { quoteColumnName(column: string): string } }).connection = {
    quoteColumnName: (column: string): string => `"${column}"`,
  };
  const formatColumns = (columns: string | Iterable<string>): string =>
    (
      builder as unknown as { formatColumns(columns: string | Iterable<string>): string }
    ).formatColumns(columns);

  it("quotes each column and joins them", () => {
    expect(formatColumns(["author_id", "name"])).toBe('"author_id","name"');
    expect(formatColumns(new Set(["isbn"]))).toBe('"isbn"');
  });

  it("passes a non-collection through unchanged", () => {
    expect(formatColumns("lower(external_id)")).toBe("lower(external_id)");
  });
});

describe("InsertAll disallow_raw_sql!", () => {
  fixtures([]);

  it("raises ArgumentError with the Rails message for a raw SQL on_duplicate", async () => {
    await expect(
      Book.upsertAll([{ name: "Rework", author_id: 1 }], {
        onDuplicate: "name = name || ';'" as ":update",
      }),
    ).rejects.toThrow(
      "Dangerous query method (method whose arguments are used as raw SQL) called: " +
        "name = name || ';'. Known-safe values can be passed by wrapping them in Arel.sql().",
    );
  });

  itIfSupports(
    "insert_conflict_target",
    "names an Array unique_by as Ruby interpolates it when no unique index matches",
    async () => {
      await expect(
        Book.upsertAll([{ name: "Rework", author_id: 1 }], { uniqueBy: ["isbn", "name"] }),
      ).rejects.toThrow('No unique index found for ["isbn", "name"]');
    },
  );

  it("raises for a plain-string on_duplicate or returning, since only a Symbol is safe", async () => {
    await expect(
      Book.upsertAll([{ name: "Rework", author_id: 1 }], { onDuplicate: "skip" as ":skip" }),
    ).rejects.toThrow(
      "Dangerous query method (method whose arguments are used as raw SQL) called: skip.",
    );
    await expect(
      Book.insertAll([{ name: "Rework", author_id: 1 }], { returning: "id" as ":id" }),
    ).rejects.toThrow(
      "Dangerous query method (method whose arguments are used as raw SQL) called: id.",
    );
    await expect(
      Book.upsertAll([{ name: "Rework", author_id: 1 }], { onDuplicate: ":skip" }),
    ).resolves.toBeDefined();
  });
});

describe("InsertAll extract_types_from_columns_on", () => {
  fixtures([]);

  it("raises UnknownAttributeError carrying a new record of the model", async () => {
    const error = await Book.insertAllBang([{ unknown_attribute: "Test" }]).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(UnknownAttributeError);
    const { record, attribute } = error as UnknownAttributeError<Book>;
    expect(record).toBeInstanceOf(Book);
    expect(record.isNewRecord()).toBe(true);
    expect(attribute).toBe("unknown_attribute");
  });
});

class DivergentPrimaryKeyBook extends Book {
  static {
    this.primaryKey = "isbn";
  }
}

describe("InsertAllTest (trails)", () => {
  const { self } = fixtures(["authors", "books"]);

  beforeAll(async () => {
    await Speedometer.loadSchema();
  });

  it.skipIf(adapterType !== "mysql")(
    "upsert all on a table without a database primary key treats the configured primary key as updatable",
    async () => {
      await self().assertQueriesMatch(
        /ON DUPLICATE KEY UPDATE[\s\S]*speedometer_id/,
        {},
        async () => {
          await Speedometer.upsertAll([{ speedometer_id: "s9", name: "Fast" }]);
        },
      );
    },
  );

  it.skipIf(!adapterSupports("insert_returning"))(
    "insert all returning uses schema-cache primary keys not the model primary key",
    async () => {
      const returningId = new RegExp(`RETURNING ${regexpEscape(self().quoteTableName("id"))}`);
      await self().assertQueriesMatch(returningId, {}, async () => {
        await DivergentPrimaryKeyBook.insertAll([
          { name: "Divergent", isbn: "9990000000001", author_id: 1 },
        ]);
      });
      const returningIsbn = new RegExp(`RETURNING ${regexpEscape(self().quoteTableName("isbn"))}`);
      await assertNoQueriesMatch(returningIsbn, async () => {
        await DivergentPrimaryKeyBook.insertAll([
          { name: "Divergent II", isbn: "9990000000002", author_id: 1 },
        ]);
      });
    },
  );
});

class LoadedNameBook extends Book {
  static {
    const cast = (value: unknown) => {
      if (value === "raises") throw new Error("cast failed");
      return value === "pending" ? new Promise(() => {}) : Promise.reject(new Error("load failed"));
    };
    this.attribute("name", Object.assign(new ValueType(), { cast }));
  }
}

describe("InsertAll on a model whose schema is not loaded", () => {
  fixtures([]);

  it.each([
    [{ name: "pending" }, { name: "bad" }],
    [{ name: "bad" }, { name: "raises" }],
    [{ name: "bad" }, { name: "bad", status: 1 }],
  ])("raises the failed load of %o and %o", async (...rows) => {
    await expect(LoadedNameBook.insertAllBang(rows)).rejects.toThrow("load failed");
  });

  it("records timestamps on a model whose columns are not loaded yet", async () => {
    await (await Car.connection)!.schemaCache.clearDataSourceCacheBang("cars");
    Car.reloadSchemaFromCache();

    await Car.insertAllBang([{ name: "cold" }]);

    const car = (await Car.findBy({ name: "cold" }))!;
    expect(car.created_at).not.toBeNull();
  });
});

describe("InsertAll::Builder", () => {
  it("delegates its timestamp readers to the InsertAll", () => {
    const keys = new Set(["name", "updated_at"]);
    const readers = { keysIncludingTimestamps: () => keys, recordTimestamps: () => true };
    const builder = new Builder({ model: Book, connection: {}, ...readers } as never);
    expect(builder.keysIncludingTimestamps()).toBe(keys);
    expect(builder.recordTimestamps()).toBe(true);
  });
});
