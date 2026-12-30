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
