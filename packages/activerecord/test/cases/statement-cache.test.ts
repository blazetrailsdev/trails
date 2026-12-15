import { describe, it, expect, beforeAll } from "vitest";
import { StatementCache } from "../../lib/statement-cache.js";
import { Book } from "../models/book.js";
import { Liquid } from "../models/liquid.js";
import { Molecule } from "../models/molecule.js";
import { Electron } from "../models/electron.js";
import { NumericData } from "../models/numeric-data.js";
import { ClothingItem } from "../models/clothing-item.js";
import { RecordNotFound } from "../../lib/errors.js";
import { fixtures } from "../support/use-fixtures.js";
import "../support/canonical-model-index.js";

fixtures([]);

beforeAll(async () => {
  await Promise.all([
    Book.loadSchema(),
    Liquid.loadSchema(),
    Molecule.loadSchema(),
    Electron.loadSchema(),
    NumericData.loadSchema(),
  ]);
});

describe("StatementCacheTest", () => {
  it("statement cache", async () => {
    await Book.create({ name: "my book" });
    await Book.create({ name: "my other book" });

    const cache = StatementCache.create(await ClothingItem.leaseConnection(), (params) => {
      return Book.where({ name: params.bind() });
    });

    let b = await cache.execute(["my book"], await ClothingItem.leaseConnection());
    expect(b[0].readAttribute("name")).toBe("my book");
    b = await cache.execute(["my other book"], await ClothingItem.leaseConnection());
    expect(b[0].readAttribute("name")).toBe("my other book");
  });

  it("statement cache id", async () => {
    const b1 = await Book.create({ name: "my book" });
    const b2 = await Book.create({ name: "my other book" });

    const cache = StatementCache.create(await ClothingItem.leaseConnection(), (params) => {
      return Book.where({ id: params.bind() });
    });

    let b = await cache.execute([b1.id], await ClothingItem.leaseConnection());
    expect(b[0].readAttribute("name")).toBe(b1.readAttribute("name"));
    b = await cache.execute([b2.id], await ClothingItem.leaseConnection());
    expect(b[0].readAttribute("name")).toBe(b2.readAttribute("name"));
  });

  it("find or create by", async () => {
    await Book.create({ name: "my book" });

    const a = (await Book.findOrCreateBy({ name: "my book" }))!;
    const b = (await Book.findOrCreateBy({ name: "my other book" }))!;

    expect(a.readAttribute("name")).toBe("my book");
    expect(b.readAttribute("name")).toBe("my other book");
  });

  it("statement cache with simple statement", async () => {
    const cache = StatementCache.create(await ClothingItem.leaseConnection(), () => {
      return Book.where({ name: "my book" }).where("author_id > 3");
    });

    await Book.create({ name: "my book", author_id: 4 });

    const books = await cache.execute([], await ClothingItem.leaseConnection());
    expect(books[0].readAttribute("name")).toBe("my book");
  });

  it("statement cache with complex statement", async () => {
    const cache = StatementCache.create(await ClothingItem.leaseConnection(), () => {
      return Liquid.joins({ ":molecules": ":electrons" }).where({
        "molecules.name": "dioxane",
        "electrons.name": "lepton",
      });
    });

    const salty = await Liquid.create({ name: "salty" });
    const molecule = await (salty as any).molecules.create({ name: "dioxane" });
    await molecule.electrons.create({ name: "lepton" });

    const liquids = await cache.execute([], await ClothingItem.leaseConnection());
    expect(liquids[0].readAttribute("name")).toBe("salty");
  });

  it("statement cache with strictly cast attribute", async () => {
    const row = await NumericData.create({ temperature: 1.5 });
    expect((await NumericData.findBy({ temperature: 1.5 }))!.id).toBe(row.id);
  });

  it("statement cache values differ", async () => {
    const cache = StatementCache.create(await ClothingItem.leaseConnection(), () => {
      return Book.where({ name: "my book" });
    });

    for (let i = 0; i < 3; i++) await Book.create({ name: "my book" });

    const firstBooks = await cache.execute([], await ClothingItem.leaseConnection());

    for (let i = 0; i < 3; i++) await Book.create({ name: "my book" });

    const additionalBooks = await cache.execute([], await ClothingItem.leaseConnection());
    expect(firstBooks.map((b) => b.id)).not.toEqual(additionalBooks.map((b) => b.id));
  });

  it("unprepared statements dont share a cache with prepared statements", async () => {
    await Book.create({ name: "my book" });
    await Book.create({ name: "my other book" });

    const book = await Book.findBy({ name: "my book" });
    const otherBook = await (
      await Book.leaseConnection()
    ).unpreparedStatement(() => {
      return Book.findBy({ name: "my other book" });
    });

    expect(book!.id).not.toBe(otherBook!.id);
  });

  it("out of range bind value returns an empty result", async () => {
    const connection = await Book.leaseConnection();
    const cache = await connection.unpreparedStatement(() =>
      StatementCache.create(connection, (params) => Book.where({ id: params.bind() })),
    );

    expect(await cache.execute([2n << 63n], connection)).toEqual([]);
  });

  it("out of range bind value returns an empty result when async", async () => {
    const connection = await Book.leaseConnection();
    const cache = await connection.unpreparedStatement(() =>
      StatementCache.create(connection, (params) => Book.where({ id: params.bind() })),
    );

    const promise = cache.execute([2n << 63n], connection, { async: true });

    expect(promise instanceof Promise).toBeTruthy();
    expect(await promise).toEqual([]);
  });

  it("find by does not use statement cache if table name is changed", async () => {
    const liquid = await Liquid.create({ name: "salty" });

    await Liquid.findBy({ name: liquid.readAttribute("name") });

    Liquid.tableName = "birds";
    try {
      expect(await Liquid.findBy({ name: liquid.readAttribute("name") })).toBeNull();
    } finally {
      Liquid.tableName = "liquid";
    }
  });

  it("find does not use statement cache if table name is changed", async () => {
    const liquid = await Liquid.create({ name: "salty" });

    await Liquid.find(liquid.id);

    Liquid.tableName = "birds";
    try {
      await expect(Liquid.find(liquid.id)).rejects.toThrow(RecordNotFound);
    } finally {
      Liquid.tableName = "liquid";
    }
  });

  it("find association does not use statement cache if table name is changed", async () => {
    const salty = await Liquid.create({ name: "salty" });
    const molecule = await (salty as any).molecules.create({ name: "dioxane" });

    expect((await molecule.association("liquid").loadTarget())!.id).toBe(salty.id);

    Liquid.tableName = "birds";
    try {
      expect(await molecule.association("liquid").forceReloadReader()).toBeNull();
    } finally {
      Liquid.tableName = "liquid";
    }
  });
});
