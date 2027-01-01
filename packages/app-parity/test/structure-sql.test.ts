import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { UNINFLECTED, schemaItems } from "../lib/schema.js";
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
