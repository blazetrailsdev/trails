import { describe, expect, it } from "vitest";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { Base } from "../../../lib/index.js";
import { RecordNotFound } from "../../../lib/errors.js";
import { fixtures } from "../../support/use-fixtures.js";
import "../../support/canonical-model-index.js";
import { Firm } from "../../models/company.js";
import { CpkAuthor } from "../../models/cpk.js";

type IdsWriter = {
  association(name: string): { idsWriter(ids: unknown[]): Promise<void>; target: Base[] };
};

describe("CollectionAssociation#ids_writer", () => {
  const { companies, cpkAuthors, cpkBooks } = fixtures(["companies", "cpkAuthors", "cpkBooks"]);

  it("casts each column of a composite id by its own type, in the order given", async () => {
    const author = (await CpkAuthor.find(
      cpkAuthors("cpk_great_author").id,
    )) as unknown as IdsWriter;
    const ids = [
      cpkBooks("cpk_great_author_second_book"),
      cpkBooks("cpk_great_author_first_book"),
    ].map((book) => (book as unknown as Base).id as unknown[]);

    await author.association("books").idsWriter(ids.map((id) => id.map(String)));

    const target = author.association("books").target.map((book) => book.id);
    expect(target).toHaveLength(2);
    expect(target).toEqual(expect.arrayContaining(ids));
  });

  it("raises TypeError for a composite id that is not an Array", async () => {
    const author = (await CpkAuthor.find(
      cpkAuthors("cpk_great_author").id,
    )) as unknown as IdsWriter;

    await expect(author.association("books").idsWriter(["12"])).rejects.toThrow(
      new TypeError("wrong argument type String (must respond to :each)"),
    );
  });

  it("names only the ids that were not found", async () => {
    const firm = (await Firm.find(companies("first_firm").id)) as unknown as IdsWriter;
    const found = companies("second_client").id;

    const error = await firm
      .association("clients")
      .idsWriter([String(found), "987654"])
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RecordNotFound);
    expect((error as Error).message).toContain("Couldn't find Client with id 987654.");
  });
});
