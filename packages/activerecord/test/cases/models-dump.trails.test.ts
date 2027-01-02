import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { underscore } from "@blazetrails/activesupport";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { generateManifest } from "../../../activerecord-cli/lib/generate-manifest.js";
import { generateModelFiles, generateModels } from "../../../activerecord-cli/lib/model-codegen.js";
import { tsApi } from "../../../activerecord-cli/lib/type-virtualization/ts-api.js";
import type { Base } from "../../lib/base.js";
import { ForeignKeyDefinition } from "../../lib/connection-adapters/abstract/schema-definitions.js";
import { categoriesPostsFixtureData } from "../fixtures/categories-posts.js";
import { fixtures } from "../support/use-fixtures.js";

function table(name: string, foreignKeys: Record<string, string> = {}) {
  return {
    name,
    primaryKey: "id",
    columns: [],
    indexes: [],
    foreignKeys: Object.entries(foreignKeys).map(
      ([column, toTable]) =>
        new ForeignKeyDefinition(name, toTable, { column, primaryKey: "id", name: `fk_${column}` }),
    ),
  };
}

afterAll(() => tsApi().close());

describe("models that ar models:dump writes", () => {
  fixtures([
    "authorAddresses",
    "authors",
    "authorFavorites",
    "categories",
    "posts",
    "categoriesPosts",
  ]);

  const constants = TopLevel as Record<string, unknown>;
  const joined = {
    Author: {
      authorAddress: 3,
      authorAddressExtra: 1,
      authorFavorites: 1,
      favoriteAuthorAuthorFavorites: 1,
    },
    AuthorAddress: { authorAddressAuthors: 3, authors: 1 },
    AuthorFavorite: { author: 1, favoriteAuthor: 1 },
  };
  let dir: string;
  let previous: Record<string, unknown>;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "models-dump-"));
    previous = { ...constants };
  });

  afterEach(async () => {
    for (const name of [...Object.keys(joined), "Category", "Post"]) {
      if (Object.hasOwn(previous, name)) constants[name] = previous[name];
      else delete constants[name];
    }
    await rm(dir, { recursive: true, force: true });
  });

  const tables = [
    table("author_addresses"),
    table("authors", {
      author_address_id: "author_addresses",
      author_address_extra_id: "author_addresses",
    }),
    table("author_favorites", { author_id: "authors", favorite_author_id: "authors" }),
  ];

  async function joinCounts(models: Record<string, typeof Base>) {
    const counts: Record<string, Record<string, unknown>> = {};
    for (const name of Object.keys(joined)) {
      counts[name] = {};
      for (const { name: association } of models[name].reflectOnAllAssociations()) {
        counts[name][association] = await models[name].joins(`:${association}`).count();
      }
    }
    return counts;
  }

  it("have associations that load and join", async () => {
    const source = generateModels(tables);
    await writeFile(join(dir, "models.ts"), source);
    const models = (await import(pathToFileURL(join(dir, "models.ts")).href)) as Record<
      string,
      typeof Base
    >;
    Object.assign(constants, models);
    expect(await joinCounts(models)).toEqual(joined);
  });

  it("have a belongsTo that loads and joins where Active Record defines the column's name", async () => {
    const source = generateModels([
      table("authors"),
      table("author_favorites", { transaction_id: "authors" }),
    ]);
    await writeFile(join(dir, "models.ts"), source);
    const models = (await import(pathToFileURL(join(dir, "models.ts")).href)) as Record<
      string,
      typeof Base
    >;
    Object.assign(constants, models);
    const { AuthorFavorite } = models;
    const [{ name }] = AuthorFavorite.reflectOnAllAssociations();
    expect(name).toBe("transactionAuthor");
    expect((await AuthorFavorite.joins(`:${name}`).toSql()).replace(/[`"]/g, "")).toContain(
      "INNER JOIN authors ON authors.id = author_favorites.transaction_id",
    );
  });

  it("have a hasAndBelongsToMany that loads and joins", async () => {
    const column = (name: string) => ({ name, type: "integer", null: false });
    const joinTable = {
      ...table("categories_posts", { category_id: "categories", post_id: "posts" }),
      primaryKey: null,
      columns: [column("category_id"), column("post_id")],
    };
    const source = generateModels([table("categories"), table("posts"), joinTable]);
    await writeFile(join(dir, "models.ts"), source);
    const models = (await import(pathToFileURL(join(dir, "models.ts")).href)) as Record<
      string,
      typeof Base
    >;
    Object.assign(constants, models);
    const { Category, Post } = models;
    const rows = Object.values(categoriesPostsFixtureData);
    expect(await Category.joins(":posts").count()).toBe(rows.length);
    expect(await Post.joins(":categories").count()).toBe(rows.length);
    const post = (await Post.find(8)) as Base & { categories: Promise<Base[]> };
    expect((await post.categories).map((category) => category.id).sort()).toEqual(
      rows.filter((row) => row.post_id === 8).map((row) => row.category_id),
    );
  });

  it("have associations that load and join from one file each, through the manifest", async () => {
    const modelsDir = join(dir, "app", "models");
    await mkdir(modelsDir, { recursive: true });
    for (const { className, source } of generateModelFiles(tables).models) {
      await writeFile(join(modelsDir, `${underscore(className)}.ts`), source);
    }
    const { path } = await generateManifest(modelsDir, dir);
    const { models } = (await import(pathToFileURL(path).href)) as { models: (typeof Base)[] };
    expect(await joinCounts(Object.fromEntries(models.map((m) => [m.name, m])))).toEqual(joined);
  });
});
