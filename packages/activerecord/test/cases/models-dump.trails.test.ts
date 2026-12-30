import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { generateModels } from "../../../activerecord-cli/lib/model-codegen.js";
import type { Base } from "../../lib/base.js";
import { ForeignKeyDefinition } from "../../lib/connection-adapters/abstract/schema-definitions.js";
import { fixtures } from "../support/use-fixtures.js";

function table(name: string, foreignKeys: Record<string, string> = {}) {
  return {
    name,
    primaryKey: "id",
    columns: [],
    foreignKeys: Object.entries(foreignKeys).map(
      ([column, toTable]) =>
        new ForeignKeyDefinition(name, toTable, { column, primaryKey: "id", name: `fk_${column}` }),
    ),
  };
}

describe("models that ar models:dump writes", () => {
  fixtures(["authorAddresses", "authors", "authorFavorites"]);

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
    for (const name of Object.keys(joined)) {
      if (Object.hasOwn(previous, name)) constants[name] = previous[name];
      else delete constants[name];
    }
    await rm(dir, { recursive: true, force: true });
  });

  it("have associations that load and join", async () => {
    const source = generateModels([
      table("author_addresses"),
      table("authors", {
        author_address_id: "author_addresses",
        author_address_extra_id: "author_addresses",
      }),
      table("author_favorites", { author_id: "authors", favorite_author_id: "authors" }),
    ]);
    await writeFile(join(dir, "models.ts"), source);
    const models = (await import(pathToFileURL(join(dir, "models.ts")).href)) as Record<
      string,
      typeof Base
    >;
    Object.assign(constants, models);

    const counts: Record<string, Record<string, unknown>> = {};
    for (const name of Object.keys(joined)) {
      counts[name] = {};
      for (const { name: association } of models[name].reflectOnAllAssociations()) {
        counts[name][association] = await models[name].joins(`:${association}`).count();
      }
    }
    expect(counts).toEqual(joined);
  });
});
