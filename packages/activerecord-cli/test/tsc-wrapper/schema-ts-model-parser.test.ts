import { describe, it, expect } from "vitest";
import { generateModels } from "../../lib/model-codegen.js";
import { parseSchemaForModels } from "../../lib/tsc-wrapper/schema-ts-model-parser.js";
import { parseSchemaTs } from "../../lib/tsc-wrapper/schema-ts-parser.js";

const FILE = "db/schema.ts";

function tableNamed(source: string, name: string) {
  const table = parseSchemaForModels(source, FILE).find((t) => t.name === name);
  if (!table) throw new Error(`table ${name} not found`);
  return table;
}

describe("parseSchemaForModels", () => {
  it("synthesizes a default `id` primary key and bigint id column", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("name");
        });
      }
    `;
    const users = tableNamed(source, "users");
    expect(users.primaryKey).toBe("id");
    expect(users.columns).toEqual([
      { name: "id", type: "bigint", null: false },
      { name: "name", type: "string", null: true },
    ]);
    expect(users.foreignKeys).toEqual([]);
  });

  it("reads a uuid primary key", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("widgets", { id: "uuid" }, (t) => {
          t.string("label");
        });
      }
    `;
    const widgets = tableNamed(source, "widgets");
    expect(widgets.primaryKey).toBe("id");
    expect(widgets.columns).toContainEqual({ name: "id", type: "uuid", null: false });
  });

  it("reads a named primary key and its declared type, as parseSchemaTs does", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("meta", { primaryKey: "key", id: "string" }, (t) => {
          t.text("value");
        });
      }
    `;
    const meta = tableNamed(source, "meta");
    expect(meta.primaryKey).toBe("key");
    expect(meta.columns).toEqual([
      { name: "key", type: "string", null: false },
      { name: "value", type: "text", null: true },
    ]);
    expect(parseSchemaTs(source, FILE)["meta"]?.["key"]?.type).toBe("string");
  });

  it("captures composite primary key column names from the literal array", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("memberships", { primaryKey: ["user_id", "group_id"], id: false }, (t) => {
          t.bigint("user_id", { null: false });
          t.bigint("group_id", { null: false });
        });
      }
    `;
    const memberships = tableNamed(source, "memberships");
    expect(memberships.primaryKey).toEqual(["user_id", "group_id"]);
    expect(memberships.columns).toEqual([
      { name: "user_id", type: "bigint", null: false },
      { name: "group_id", type: "bigint", null: false },
    ]);
  });

  it("returns null primaryKey and no id column for `id: false` tables", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("logs", { id: false }, (t) => {
          t.string("message");
        });
      }
    `;
    const logs = tableNamed(source, "logs");
    expect(logs.primaryKey).toBeNull();
    expect(logs.columns).toEqual([{ name: "message", type: "string", null: true }]);
  });

  it("parses a foreign key with an explicit column option", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("books", { force: "cascade" }, (t) => {
          t.string("title");
        });
        await ctx.addForeignKey("books", "authors", { column: "author_id" });
      }
    `;
    const books = tableNamed(source, "books");
    expect(books.foreignKeys).toHaveLength(1);
    const fk = books.foreignKeys[0];
    expect(fk.fromTable).toBe("books");
    expect(fk.toTable).toBe("authors");
    expect(fk.column).toBe("author_id");
    expect(fk.primaryKey).toBe("id");
    expect(fk.isValidate).toBe(true);
  });

  it("infers the FK column from the Rails convention when the option is absent", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("reviews", { force: "cascade" }, (t) => {
          t.text("body");
        });
        await ctx.addForeignKey("reviews", "books");
      }
    `;
    const fk = tableNamed(source, "reviews").foreignKeys[0];
    expect(fk.column).toBe("book_id");
    expect(fk.name).toBe("fk_rails_924a0b30ca");
  });

  it("synthesizes a hash-format name for composite FK columns (joins with _and_)", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("memberships", { force: "cascade" }, (t) => {
          t.bigint("tenant_id");
          t.bigint("account_id");
        });
        await ctx.addForeignKey("memberships", "accounts", { column: "tenant_id,account_id" });
      }
    `;
    const fk = tableNamed(source, "memberships").foreignKeys[0];
    expect(fk.column).toBe("tenant_id,account_id");
    expect(fk.name).toBe("fk_rails_4bc705af9c");
  });

  it("reads onDelete, primaryKey, and validate options off a foreign key", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("comments", { force: "cascade" }, (t) => {
          t.text("body");
        });
        await ctx.addForeignKey("comments", "posts", { column: "post_id", primaryKey: "uuid", onDelete: "cascade", validate: false });
      }
    `;
    const fk = tableNamed(source, "comments").foreignKeys[0];
    expect(fk.column).toBe("post_id");
    expect(fk.primaryKey).toBe("uuid");
    expect(fk.onDelete).toBe("cascade");
    expect(fk.isValidate).toBe(false);
  });

  it("handles multiple tables with cross-table foreign keys", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("authors", { force: "cascade" }, (t) => {
          t.string("name");
        });
        await ctx.createTable("books", { force: "cascade" }, (t) => {
          t.string("title");
        });
        await ctx.createTable("reviews", { force: "cascade" }, (t) => {
          t.text("body");
        });
        await ctx.addForeignKey("books", "authors", { column: "author_id" });
        await ctx.addForeignKey("reviews", "books", { column: "book_id" });
      }
    `;
    const tables = parseSchemaForModels(source, FILE);
    expect(tables.map((t) => t.name)).toEqual(["authors", "books", "reviews"]);
    expect(tables.find((t) => t.name === "authors")!.foreignKeys).toEqual([]);
    expect(tables.find((t) => t.name === "books")!.foreignKeys).toHaveLength(1);
    expect(tables.find((t) => t.name === "books")!.foreignKeys[0].toTable).toBe("authors");
    expect(tables.find((t) => t.name === "reviews")!.foreignKeys[0].column).toBe("book_id");
  });

  it("produces a shape generateModels consumes into correct classes and associations", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("authors", { force: "cascade" }, (t) => {
          t.string("name");
        });
        await ctx.createTable("books", { force: "cascade" }, (t) => {
          t.string("title");
        });
        await ctx.addForeignKey("books", "authors", { column: "author_id" });
      }
    `;
    const out = generateModels(parseSchemaForModels(source, FILE), { noHeader: true });
    expect(out).toContain("export class Author extends Base {");
    expect(out).toContain("export class Book extends Base {");
    expect(out).toContain('this.belongsTo("author");');
    expect(out).toContain('this.hasMany("books");');
  });

  it("reads null: false, t.index, t.uniqueConstraint and addIndex", () => {
    const source = `
      export default async function defineSchema(ctx) {
        await ctx.createTable("profiles", { force: "cascade" }, (t) => {
          t.bigint("author_id", { null: false });
          t.bigint("editor_id");
          t.index(["author_id"], { name: "index_profiles_on_author_id", unique: true });
          t.index("editor_id", { name: "index_profiles_on_editor_id" });
          t.uniqueConstraint(["editor_id"], { name: "one_editor" });
        });
        await ctx.addIndex("profiles", ["editor_id"], { unique: true, where: "active" });
        await ctx.addIndex("profiles", ["author_id", "editor_id"], { unique: true });
      }
    `;
    const profiles = tableNamed(source, "profiles");
    expect(profiles.columns).toEqual([
      { name: "id", type: "bigint", null: false },
      { name: "author_id", type: "bigint", null: false },
      { name: "editor_id", type: "bigint", null: true },
    ]);
    expect(profiles.indexes).toEqual([
      { columns: ["author_id"], unique: true },
      { columns: ["editor_id"], unique: false },
      { columns: ["editor_id"], unique: true },
      { columns: ["editor_id"], unique: true, where: "active" },
      { columns: ["author_id", "editor_id"], unique: true },
    ]);
  });

  it.each([
    ["<SQLite3Adapter>", "integer"],
    ["<PostgreSQLAdapter>", "bigint"],
    ["<Mysql2Adapter>", "bigint"],
    ["", "bigint"],
  ])("reads a default id from define%s as %s", (adapter, expected) => {
    const source = `
      await Schema.get(8.1).define${adapter}({ version: 1 }, async (ctx) => {
        await ctx.createTable("authors", { force: "cascade" }, (t) => {});
        await ctx.createTable("profiles", { primaryKey: "author_id", force: "cascade" }, (t) => {});
        await ctx.createTable("books", { id: "primary_key", force: "cascade" }, (t) => {});
        await ctx.createTable("tokens", { id: "ulid", force: "cascade" }, (t) => {});
        await ctx.createTable("logs", { id: "serial", force: "cascade" }, (t) => {});
        await ctx.createTable("events", { id: "bigserial", force: "cascade" }, (t) => {});
      });
    `;
    expect(parseSchemaForModels(source, FILE).map(({ columns }) => columns[0].type)).toEqual([
      expected,
      expected,
      expected,
      "ulid",
      "integer",
      "bigint",
    ]);
  });

  it("reads the serial columns of a composite primary key as the integers they are", () => {
    const shops = tableNamed(
      `
      export default async function defineSchema(ctx) {
        await ctx.createTable("shops", { primaryKey: ["region_id", "id"] }, (t) => {
          t.serial("region_id", { null: false });
          t.bigserial("id", { null: false });
        });
      }
    `,
      "shops",
    );
    expect(shops.columns.map(({ type }) => type)).toEqual(["integer", "bigint"]);
  });

  it("reads the columns of a composite foreign key", () => {
    const books = tableNamed(
      `
      export default async function defineSchema(ctx) {
        await ctx.createTable("books", { force: "cascade" }, (t) => {});
        await ctx.addForeignKey("books", "editions", {
          column: ["edition_id", "shop_id"],
          primaryKey: ["id", "shop_id"],
        });
      }
    `,
      "books",
    );
    expect(books.foreignKeys[0].column).toEqual(["edition_id", "shop_id"]);
    expect(books.foreignKeys[0].primaryKey).toEqual(["id", "shop_id"]);
  });
});
