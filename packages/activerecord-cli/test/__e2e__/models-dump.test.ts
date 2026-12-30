import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, readFile, writeFile } from "fs/promises";
import { join } from "path";
import { pathToFileURL } from "url";
import { TopLevel } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/activerecord";
import { run } from "../../lib/bin/trails-models-dump.js";
import { mkE2eTmpDir, teardownE2eFixture } from "./helpers.js";

const SCHEMA = `
export default async function defineSchema(ctx) {
  await ctx.createTable("author_addresses", { force: "cascade" }, (t) => {});
  await ctx.createTable("authors", { force: "cascade" }, (t) => {
    t.string("name", { null: false });
    t.bigint("author_address_id");
    t.bigint("author_address_extra_id");
  });
  await ctx.createTable("author_favorites", { force: "cascade" }, (t) => {
    t.integer("author_id");
    t.integer("favorite_author_id");
  });
  await ctx.addForeignKey("authors", "author_addresses", { column: "author_address_id" });
  await ctx.addForeignKey("authors", "author_addresses", { column: "author_address_extra_id" });
  await ctx.addForeignKey("author_favorites", "authors", { column: "author_id" });
  await ctx.addForeignKey("author_favorites", "authors", { column: "favorite_author_id" });
}
`;

describe.skipIf(process.platform === "win32")("models:dump against a database", () => {
  const names = ["Author", "AuthorAddress", "AuthorFavorite"];
  let tmpDir: string;
  let previous: Record<string, unknown>;

  beforeEach(async () => {
    tmpDir = await mkE2eTmpDir("ar-models-dump-");
    previous = Object.fromEntries(
      names.map((name) => [name, (TopLevel as Record<string, unknown>)[name]]),
    );
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    Object.assign(TopLevel, previous);
    await Base.removeConnection();
    await teardownE2eFixture(tmpDir);
  });

  it("writes associations that join", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const schemaPath = join(tmpDir, "db", "schema.ts");
    const modelsPath = join(tmpDir, "app", "models.ts");
    await mkdir(join(tmpDir, "db"));
    await writeFile(schemaPath, SCHEMA);
    expect(await run(["--schema", schemaPath, "--out", modelsPath])).toBe(0);
    expect(await readFile(modelsPath, "utf8")).toContain(
      'this.hasMany("favoriteAuthorAuthorFavorites", { className: "AuthorFavorite", foreignKey: "favorite_author_id" });',
    );

    await Base.establishConnection({ adapter: "sqlite3", database: join(tmpDir, "test.sqlite3") });
    const { default: defineSchema } = await import(pathToFileURL(schemaPath).href);
    await Base.withConnection((connection) => defineSchema(connection));
    const models = (await import(pathToFileURL(modelsPath).href)) as Record<string, typeof Base>;
    Object.assign(TopLevel, models);

    const address = await models.AuthorAddress.createBang({});
    const author = await models.Author.createBang({
      name: "David",
      author_address_id: address.id,
      author_address_extra_id: address.id,
    });
    await models.AuthorFavorite.createBang({
      author_id: author.id,
      favorite_author_id: author.id,
    });

    const joined: Record<string, string[]> = {};
    for (const name of names) {
      const reflections = models[name].reflectOnAllAssociations();
      joined[name] = reflections.map((reflection) => reflection.name).sort();
      for (const association of joined[name]) {
        expect(await models[name].joins(association).count(), `${name}.${association}`).toBe(1);
      }
    }
    expect(joined).toEqual({
      Author: [
        "authorAddress",
        "authorAddressExtra",
        "authorFavorites",
        "favoriteAuthorAuthorFavorites",
      ],
      AuthorAddress: ["authorAddressAuthors", "authors"],
      AuthorFavorite: ["author", "favoriteAuthor"],
    });
  });
});
