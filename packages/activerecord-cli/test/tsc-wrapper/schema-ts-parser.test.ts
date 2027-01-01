import { describe, it, expect } from "vitest";
import ts5 from "typescript-5";
import { parseSchemaDefinition, parseSchemaTs } from "../../lib/tsc-wrapper/schema-ts-parser.js";
import { withTypeScript } from "../../lib/type-virtualization/ts-ast.js";

const FILE = "db/schema.ts";

describe("parseSchemaTs", () => {
  it("parses basic columns and synthesizes default id", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("name");
          t.integer("age");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["users"]).toMatchObject({
      id: { type: "bigint", null: false },
      name: { type: "string", null: true },
      age: { type: "integer", null: true },
    });
  });

  it("respects null: false on columns", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("posts", { force: "cascade" }, (t) => {
          t.string("title", { null: false });
          t.text("body");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["posts"]["title"]).toEqual({ type: "string", null: false });
    expect(result["posts"]["body"]).toEqual({ type: "text", null: true });
  });

  it("handles arrays: array: true → type: array + arrayElementType", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("items", { force: "cascade" }, (t) => {
          t.string("tags", { array: true });
          t.integer("scores", { array: true, null: false });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["items"]["tags"]).toEqual({
      type: "array",
      null: true,
      arrayElementType: "string",
    });
    expect(result["items"]["scores"]).toEqual({
      type: "array",
      null: false,
      arrayElementType: "integer",
    });
  });

  it("handles t.enum columns", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("articles", { force: "cascade" }, (t) => {
          t.enum("status", { enumType: "article_status", null: false });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["articles"]["status"]).toEqual({ type: "enum", null: false });
  });

  it("handles t.column fallback with raw SQL type", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("widgets", { force: "cascade" }, (t) => {
          t.column("data", "jsonb", { null: false });
          t.column("extra", "tsvector");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["widgets"]["data"]).toEqual({ type: "jsonb", null: false });
    expect(result["widgets"]["extra"]).toEqual({ type: "tsvector", null: true });
  });

  it("t.column with array: true → type: array + arrayElementType", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("things", { force: "cascade" }, (t) => {
          t.column("labels", "citext", { array: true, null: false });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["things"]["labels"]).toEqual({
      type: "array",
      null: false,
      arrayElementType: "citext",
    });
  });

  it("t.checkConstraint inside block does not become a phantom column", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("products", { force: "cascade" }, (t) => {
          t.decimal("price", { null: false });
          t.checkConstraint("price > 0", { name: "chk_price" });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(Object.keys(result["products"])).not.toContain("price > 0");
    expect(Object.keys(result["products"])).not.toContain("checkConstraint");
    expect(result["products"]["price"]).toEqual({ type: "decimal", null: false });
  });

  it("t.index on an expression does not become a phantom column", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("owners", { force: "cascade" }, (t) => {
          t.string("login", { null: false });
          t.index("lower((login)::text)", { name: "index_owners_on_lower_login", unique: true });
          t.index("login", { name: "index_owners_on_login" });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(Object.keys(result["owners"])).toEqual(["id", "login"]);
    expect(result["owners"]["login"]).toEqual({ type: "string", null: false });
  });

  it("primaryKey: 'key' with id: 'string' → the primary key column takes that name and type", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("settings", { primaryKey: "key", id: "string", force: "cascade" }, (t) => {
          t.text("value");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["settings"]).not.toHaveProperty("id");
    expect(result["settings"]["key"]).toEqual({ type: "string", null: false, primaryKey: 0 });
  });

  it.each([
    ["{}", "bigint"],
    ['{ force: "cascade" }', "bigint"],
    ['{ id: "primary_key" }', "bigint"],
    ['{ id: { type: "primary_key" } }', "bigint"],
    ['{ id: "bigint" }', "bigint"],
    ['{ id: "bigserial" }', "bigint"],
    ['{ id: "serial" }', "integer"],
    ['{ id: "integer" }', "integer"],
    ['{ id: "ulid" }', "ulid"],
    ['{ id: { type: "enum", enumType: "author_kind" } }', "enum"],
  ])("createTable options %s give a %s primary key", (options, type) => {
    const source = `await ctx.createTable("authors", ${options}, (t) => {});`;
    expect(parseSchemaTs(source, FILE)["authors"]["id"]).toEqual({
      type,
      null: false,
      primaryKey: 0,
    });
  });

  it("id: 'serial' is an integer, and an id with options keeps its type", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("counters", { id: "serial", force: "cascade" }, (t) => {});
        await ctx.createTable("tokens", { id: { type: "string", limit: 36 }, force: "cascade" }, (t) => {});
        await ctx.createTable("events", { id: { type: "bigint", unsigned: true }, force: "cascade" }, (t) => {});
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["counters"]["id"]).toEqual({ type: "integer", null: false, primaryKey: 0 });
    expect(result["tokens"]["id"]).toEqual({ type: "string", null: false, primaryKey: 0 });
    expect(result["events"]["id"]).toEqual({ type: "bigint", null: false, primaryKey: 0 });
  });

  it("id: false → no id column synthesized", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("schema_migrations", { id: false, force: "cascade" }, (t) => {
          t.string("version", { null: false });
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["schema_migrations"]).not.toHaveProperty("id");
    expect(result["schema_migrations"]["version"]).toEqual({ type: "string", null: false });
  });

  it("id: 'uuid' → id column with type uuid", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("tokens", { id: "uuid", force: "cascade" }, (t) => {
          t.string("value");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["tokens"]["id"]).toEqual({ type: "uuid", null: false, primaryKey: 0 });
  });

  it("composite primaryKey: [...] → id: false, PK cols captured from body", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("taggings", { primaryKey: ["tag_id", "taggable_id"], id: false, force: "cascade" }, (t) => {
          t.integer("tag_id", { null: false });
          t.integer("taggable_id", { null: false });
          t.string("taggable_type");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["taggings"]).not.toHaveProperty("id");
    expect(result["taggings"]["tag_id"]).toEqual({
      type: "integer",
      null: false,
      primaryKey: 0,
    });
    expect(result["taggings"]["taggable_id"]).toEqual({
      type: "integer",
      null: false,
      primaryKey: 1,
    });
    expect(result["taggings"]["taggable_type"]).toEqual({ type: "string", null: true });
  });

  it("datetime columns resolve correctly (no t.timestamps() expansion needed — SchemaDumper expands inline)", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("events", { force: "cascade" }, (t) => {
          t.datetime("created_at", { null: false });
          t.datetime("updated_at", { null: false });
          t.datetime("occurred_at");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["events"]["created_at"]).toEqual({ type: "datetime", null: false });
    expect(result["events"]["updated_at"]).toEqual({ type: "datetime", null: false });
    expect(result["events"]["occurred_at"]).toEqual({ type: "datetime", null: true });
  });

  it("t.timestamps() expands to created_at + updated_at (not-null datetime)", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("logs", { force: "cascade" }, (t) => {
          t.string("message");
          t.timestamps();
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["logs"]["created_at"]).toEqual({ type: "datetime", null: false });
    expect(result["logs"]["updated_at"]).toEqual({ type: "datetime", null: false });
  });

  it("skips createTable with concise (non-block) arrow body without crashing", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("weird", { force: "cascade" }, (t) => void t);
        await ctx.createTable("normal", { force: "cascade" }, (t) => {
          t.string("name");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(result["weird"]).toBeDefined();
    expect(result["weird"]).not.toHaveProperty("name");
    expect(result["normal"]["name"]).toEqual({ type: "string", null: true });
  });

  it("parses multiple tables", () => {
    const source = `
      export default async function defineSchema(ctx: MigrationContext) {
        await ctx.createTable("users", { force: "cascade" }, (t) => {
          t.string("email", { null: false });
        });
        await ctx.createTable("posts", { force: "cascade" }, (t) => {
          t.integer("user_id");
          t.text("content");
        });
      }
    `;
    const result = parseSchemaTs(source, FILE);
    expect(Object.keys(result)).toEqual(expect.arrayContaining(["users", "posts"]));
    expect(result["users"]["email"]).toEqual({ type: "string", null: false });
    expect(result["posts"]["user_id"]).toEqual({ type: "integer", null: true });
    expect(result["posts"]["content"]).toEqual({ type: "text", null: true });
  });
});

describe("parseSchemaDefinition", () => {
  it("reads each statement of the define block with literal arguments", () => {
    const source = `
      import { Schema } from "@blazetrails/activerecord";
      await Schema.get(8).define<SQLite3Adapter>({ version: 2026_10_31_120000 }, async (ctx) => {
        await ctx.createTable("users", { id: false }, (t) => {
          t.integer("role", { default: -1, null: false });
          t.datetime("at", { default: () => "now()", precision: null });
          t.jsonb("j", { default: { ["__proto__"]: 1 } });
          t.int8range("r", { default: new Range(-9007199254740993n, 10n, true) });
          t.daterange("d", { default: new Range(null, "2025-01-01") });
          t.binary("b", { default: new Uint8Array([27, 0, 255]) });
          t.index(["role"], { name: "i", order: { role: "desc" }, unique: true });
        });
        await ctx.addForeignKey("users", "books", { column: COLUMN });
        if (debug) return;
      });
    `;
    expect(parseSchemaDefinition(source, FILE)).toEqual({
      schemaVersion: "8",
      info: { version: 20261031120000 },
      statements: [
        {
          call: "createTable",
          args: ["users", { id: false }],
          body: [
            { call: "integer", args: ["role", { default: -1, null: false }] },
            { call: "datetime", args: ["at", { default: { $lambda: "now()" }, precision: null }] },
            { call: "jsonb", args: ["j", { default: { ["__proto__"]: 1 } }] },
            {
              call: "int8range",
              args: ["r", { default: { $range: [{ $code: "-9007199254740993" }, 10, true] } }],
            },
            {
              call: "daterange",
              args: ["d", { default: { $range: [null, "2025-01-01", false] } }],
            },
            { call: "binary", args: ["b", { default: { $bytes: [27, 0, 255] } }] },
            {
              call: "index",
              args: [["role"], { name: "i", order: { role: "desc" }, unique: true }],
            },
          ],
        },
        { call: "addForeignKey", args: ["users", "books", { column: { $code: "COLUMN" } }] },
        { call: null, args: ["if (debug) return;"] },
      ],
    });
  });

  it("is null for a file with no define block", () => {
    expect(parseSchemaDefinition("export const x = 1;", FILE)).toBeNull();
  });

  it.each<[string, typeof parseSchemaDefinition]>([
    ["TypeScript 7", parseSchemaDefinition],
    ["TypeScript 5", (...args) => withTypeScript(ts5, () => parseSchemaDefinition(...args))],
  ])("raises on a schema %s cannot parse instead of answering part of it", (_name, parse) => {
    const dump = (body: string) => `import { Schema } from "@blazetrails/activerecord";
await Schema.get(8).define({}, async (ctx) => {
  await ctx.createTable("users", {}, (t) => {
    t.integer("role");
  });

${body}
});
`;
    expect(() => parse(dump("  # Could not dump table"), FILE)).toThrow(
      new SyntaxError("db/schema.ts is not valid TypeScript"),
    );
    expect(() => parse(dump("  await ctx.createTable("), FILE)).toThrow(SyntaxError);
    expect(parse(dump("// Could not dump table"), FILE)?.statements).toHaveLength(1);
  });
});
