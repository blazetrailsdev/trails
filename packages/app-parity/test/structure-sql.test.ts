import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { UNINFLECTED, schemaItems, type RubySchema } from "../lib/schema.js";
import { loadSchemaTsParser } from "../lib/optional-peers.js";
import { STRUCTURE_SQL_DIALECTS } from "../lib/sql-tokens.js";
import { parseStructureSql } from "../lib/structure-sql.js";

it.each(STRUCTURE_SQL_DIALECTS)("reads a dump of %s", async (dialect) => {
  const file = `${import.meta.dirname}/fixtures/structure/${dialect}.sql`;
  const definition = parseStructureSql(await readFile(file, "utf8"), dialect);
  const items = schemaItems(definition, UNINFLECTED);
  expect(
    items.map(({ name, line, ...rest }) => `${line} ${name} ${JSON.stringify(rest)}`),
  ).toMatchSnapshot();
});

it.each([
  ["postgresql", String.raw`bytea DEFAULT '\x1b00ff'::bytea`],
  ["mysql", "binary(3) DEFAULT 0x1B00FF"],
  ["sqlite", "blob DEFAULT x'1b00ff'"],
] as const)("reads the bytes of a binary default of %s", (dialect, column) => {
  const definition = parseStructureSql(`CREATE TABLE a (b ${column});`, dialect);
  const item = schemaItems(definition, UNINFLECTED).find((i) => i.name === "a.b");
  expect(item?.options.default).toEqual({ $bytes: [27, 0, 255] });
});

it("gives a table the columns of the tables it inherits from", () => {
  const sql = `CREATE TABLE audit.a (x text); CREATE TABLE public.a (y text);
CREATE TABLE audit.c (z text) INHERITS (audit.a);
CREATE TABLE public.d (z text) INHERITS (public.a, audit."a")
WITH (fillfactor='70');`;
  const items = schemaItems(parseStructureSql(sql, "postgresql"), UNINFLECTED);
  const names = items.map((i) => i.name).filter((name) => /\b[cd]\.\w+$|unread/.test(name));
  expect(names).toEqual(["audit.c.x", "audit.c.z", "d.y", "d.x", "d.z"]);
});

it.each([
  ["int4range", "[1,10)", "new Range(1, 10, true)", "new Range(1, 10)"],
  ["int4range", "(,10)", "new Range(-Infinity, 10, true)", "new Range(1, 10, true)"],
  ["int4range", "[1,)", "new Range(1, Infinity, true)", "new Range(1, null, true)"],
  ["int4range", "(,)", "new Range(-Infinity, Infinity, true)", "new Range(null, null, true)"],
  ["int8range", "[9007199254740993,)", "new Range(9007199254740993n, Infinity, true)", "1"],
  ["numrange", "[1,2.50]", 'new Range("1.0", "2.5")', 'new Range("1", "2.5")'],
  ["numrange", "[1.5,Infinity)", 'new Range("1.5", null, true)', 'new Range(null, "1.5", true)'],
  ["daterange", "[2024-01-01,)", 'new Range("2024-01-01", null, true)', '"[2024-01-01,)"'],
  ["daterange", "[-infinity,2024-01-01)", 'new Range(null, "2024-01-01", true)', "null"],
  [
    "tsrange",
    '["2024-01-01 00:00:00","2025-01-01 00:00:00.5")',
    'new Range("2024-01-01 00:00:00", "2025-01-01 00:00:00", true)',
    'new Range("2024-01-01 00:00:00", "2025-01-01 00:00:01", true)',
  ],
  [
    "tstzrange",
    '["2024-01-01 02:00:00+02",infinity]',
    'new Range("2024-01-01 00:00:00", null)',
    'new Range("2024-01-01 02:00:00", null)',
  ],
  ["int4range", "empty", "null", "new Range(0, 0, true)"],
  ["int4range", "", "null", '""'],
])("compares a %s default of %s with schema.ts", async (type, sql, port, other) => {
  const { parseSchemaDefinition } = await loadSchemaTsParser();
  const columns = (definition: RubySchema) =>
    schemaItems(definition, UNINFLECTED).find((i) => i.name === "a.c")?.options;
  const ported = (value: string) =>
    columns(
      parseSchemaDefinition(
        `await Schema.get(8).define({ version: 0 }, async (ctx) => {
          await ctx.createTable("a", { id: false }, (t) => { t.${type}("c", { default: ${value} }); });
        });`,
        "db/schema.ts",
      )!,
    );
  const dumped = columns(
    parseStructureSql(`CREATE TABLE public.a (c ${type} DEFAULT '${sql}'::${type});`, "postgresql"),
  );
  expect(dumped).toEqual(ported(port));
  expect(dumped).not.toEqual(ported(other));
});

it("reads each range of an array default, and leaves one Ruby has no Range for", () => {
  const sql = String.raw`CREATE TABLE public.a (
    b int4range[] DEFAULT '{"[1,10)",empty}'::int4range[],
    c numrange DEFAULT '(1.5,2)'::numrange,
    d int8range DEFAULT '(9007199254740993,9007199254740999)'::int8range);`;
  const items = schemaItems(parseStructureSql(sql, "postgresql"), UNINFLECTED);
  expect(items.find((i) => i.name === "a.b")?.options.default).toEqual([
    { $range: [1, 10, true] },
    null,
  ]);
  expect(items.find((i) => i.name === "a.c")?.options.default).toBe("(1.5,2)");
  expect(items.find((i) => i.name === "a.d")?.options.default).toBe(
    "(9007199254740993,9007199254740999)",
  );
});
