import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { extractRuby, type FileResult } from "../lib/app-compare.js";
import { resolveLevels, type ResolvedLevels } from "../lib/levels.js";
import { compareSchema } from "../lib/schema.js";

const PROBE = 'require "prism"; exit((RUBY_VERSION.split(".").map(&:to_i) <=> [3, 3]) >= 0)';
const hasRuby = spawnSync("ruby", ["-e", PROBE]).status === 0;

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "app-parity-schema-"));
  await mkdir(path.join(dir, "rails/db"), { recursive: true });
  await mkdir(path.join(dir, "port/db"), { recursive: true });
});
afterEach(() => rm(dir, { recursive: true }));

const RUBY = "ActiveRecord::Schema[8.0].define(version: 2026_01_02_030405) do";
const TS = "await Schema.get(8).define({ version: 2026_01_02_030405 }, async (ctx) => {";

async function compare(
  rails: string,
  port: string | null,
  { ruby = RUBY, ts = TS, levels = resolveLevels() as ResolvedLevels } = {},
): Promise<FileResult> {
  await writeFile(path.join(dir, "rails/db/schema.rb"), `${ruby}\n${rails}\nend\n`);
  if (port !== null) await writeFile(path.join(dir, "port/db/schema.ts"), `${ts}\n${port}\n});\n`);
  const app = { rubyRoot: path.join(dir, "rails"), tsRoot: path.join(dir, "port"), levels };
  const [result] = await compareSchema(app, await extractRuby(app.rubyRoot));
  return result;
}

const open = (result: FileResult) =>
  result.items
    .filter((i) => i.status !== "matched")
    .map((i) => `${i.name}: ${i.detail ?? i.status}`);

describe.runIf(hasRuby)("compareSchema", () => {
  it("does not report a difference in order, comments or names", async () => {
    const result = await compare(
      `enable_extension "plpgsql"
       create_table "books", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade, comment: "x" do |t|
         t.string "title", limit: 80, null: false
         t.decimal "price", precision: 10, scale: 2, default: "0.0"
         t.enum "status", enum_type: "book_status"
         t.index ["title"], name: "a", unique: true, where: "(price > 0)"
         t.index ["title"], name: "b"
         t.check_constraint "price > 0", name: "c"
       end
       create_table "edits", primary_key: ["a", "b"], force: :cascade do |t|
         t.integer "a"
         t.integer "b"
       end
       add_foreign_key "books", "edits", on_delete: :cascade`,
      `await ctx.enableExtension("pg_catalog.plpgsql");
       await ctx.createTable("edits", { primaryKey: ["a", "b"], force: "cascade" }, (t) => {
         t.integer("b");
         t.integer("a");
       });
       await ctx.createTable("books", { id: "uuid", default: () => "gen_random_uuid()" }, (t) => {
         t.enum("status", { enumType: "book_status" });
         t.decimal("price", { precision: 10, scale: 2, default: "0.0" });
         t.string("title", { limit: 80, null: false });
         t.index(["title"], { name: "y" });
         t.index(["title"], { name: "z", unique: true, where: "(price > 0)" });
         t.checkConstraint("price > 0", { name: "d" });
       });
       await ctx.addForeignKey("books", "edits", { onDelete: "cascade", name: "fk" });`,
    );
    expect(open(result)).toEqual([]);
    expect(result.extra).toEqual([]);
    expect(result.items).toHaveLength(14);
  });

  it("reports each difference with both values", async () => {
    const result = await compare(
      `enable_extension "citext"
       create_table "books", force: :cascade do |t|
         t.string "title", limit: 80, null: false
         t.integer "pages", default: 0
         t.boolean "hidden", default: false
         t.datetime "read_at", precision: 3
         t.string "isbn"
         t.index ["title"], name: "a", unique: true
       end
       create_table "edits", force: :cascade do |t|
         t.text "body"
       end
       add_foreign_key "books", "edits", on_delete: :cascade`,
      `await ctx.createTable("books", { force: "cascade" }, (t) => {
         t.text("title", { limit: 90 });
         t.integer("pages", { default: 1 });
         t.boolean("hidden");
         t.datetime("read_at");
         t.string("subtitle");
         t.index(["title"], { name: "a", where: "x" });
       });
       await ctx.createTable("pages", { force: "cascade" }, (t) => {});
       await ctx.addForeignKey("books", "edits");`,
      { ts: TS.replace("030405", "030406") },
    );
    expect(open(result)).toEqual([
      "version: version: 20260102030405 → 20260102030406",
      "extension citext: missing",
      'books.title: type: "string" → "text"; null: false → true; limit: 80 → 90',
      "books.pages: default: 0 → 1",
      "books.hidden: default: false → none",
      "books.read_at: precision: 3 → 6",
      "books.isbn: missing",
      'books index (title): unique: true → none; where: none → "x"',
      "edits: missing",
      "edits.id: missing",
      "edits.body: missing",
      'books foreign key → edits: onDelete: "cascade" → none',
    ]);
    expect(result.extra).toEqual(["books.subtitle", "pages", "pages.id"]);
    expect(result.items.find((i) => i.name === "edits.body")?.line).toBe(12);
  });

  it("expands join tables, references and timestamps to what a dump writes", async () => {
    const result = await compare(
      `create_join_table :books, :people
       create_table :edits do |t|
         t.references :person, null: false, foreign_key: true
         t.belongs_to :leafable, polymorphic: true
         t.string :a, :b
         t.timestamps
       end
       add_index :edits, :a, unique: true`,
      `await ctx.createTable("books_people", { id: false }, (t) => {
         t.bigint("book_id", { null: false });
         t.bigint("person_id", { null: false });
       });
       await ctx.createTable("edits", {}, (t) => {
         t.bigint("person_id", { null: false });
         t.string("leafable_type");
         t.bigint("leafable_id");
         t.string("a");
         t.string("b");
         t.datetime("created_at", { null: false });
         t.datetime("updated_at", { null: false });
         t.index(["person_id"], { name: "x" });
         t.index(["leafable_type", "leafable_id"], { name: "y" });
         t.index(["a"], { name: "z", unique: true });
       });
       await ctx.addForeignKey("edits", "people");`,
    );
    expect(open(result)).toEqual([]);
    expect(result.extra).toEqual([]);
  });

  it("reads a datetime of a schema older than 7.0 as having no precision", async () => {
    const rails = `create_table "a" do |t|
         t.datetime "x", precision: 6
         t.datetime "y"
       end`;
    const port = `await ctx.createTable("a", {}, (t) => {
         t.datetime("x");
         t.datetime("y");
       });`;
    const ruby = RUBY.replace("[8.0]", "");
    expect(open(await compare(rails, port, { ruby }))).toEqual(["a.y: precision: none → 6"]);
  });

  it("lists a statement it cannot read", async () => {
    const result = await compare(`if ENV["X"]\n  enable_extension "x"\nend`, "");
    expect(open(result)).toEqual(['unread: if ENV["X"] enable_extension "x" end: missing']);
  });

  it("does not read the port when the level is disabled or it has no schema", async () => {
    const rails = `create_table "a", force: :cascade`;
    const missing = ["version: missing", "a: missing", "a.id: missing"];
    const none = await compare(rails, null);
    expect(none.tsFile).toBeNull();
    expect(open(none)).toEqual(missing);
    const levels = resolveLevels({ schema: { disabled: { reason: "later" } } });
    expect(open(await compare(rails, "", { ts: "nothing(() => {", levels }))).toEqual(missing);
  });

  it("fails on a file with no define block", async () => {
    await expect(compare("", "", { ts: "nothing(() => {" })).rejects.toThrow(
      "db/schema.ts has no Schema.define block",
    );
    await expect(compare("", "", { ruby: "foo do" })).rejects.toThrow(
      "db/schema.rb has no ActiveRecord::Schema.define block",
    );
  });
});
