import { describe, expect, it } from "vitest";
import { quoteTableName } from "../../support/quote-regex.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Book } from "../../models/book.js";
import { Person } from "../../models/person.js";
import { Topic } from "../../models/topic.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";

const QUOTED = [
  ':title"; DROP TABLE topics; --',
  ":title`; DROP TABLE topics; --",
  ":title'; DROP TABLE topics; --",
];

describe("text that starts with a colon, as a query argument", () => {
  fixtures({ topics: [Topic, {}], people: [Person, {}], books: [Book, {}] });

  it.each(QUOTED)("order, reorder, select and pluck quote %s as one name", async (text) => {
    const quoted = quoteTableName(text.slice(1));
    expect(Topic.order(text).toSql()).toContain(`${quoted} ASC`);
    expect(Topic.reorder(text).toSql()).toContain(`${quoted} ASC`);
    expect(Topic.select(text).toSql()).toContain(quoted);
    await expect(
      Topic.transaction(async () => await Topic.pluck(text), { requiresNew: true }),
    ).rejects.toThrow();
    expect(await Topic.count()).toBe(await Topic.all().size());
  });

  it("numericality rejects it, as Ruby does a String", async () => {
    for (const lock_version of [":abc", ":-5"]) {
      class Numbered extends Person {
        static {
          this.validates("lock_version", { numericality: true, allowNil: true });
        }
      }
      expect(await new Numbered({ first_name: "colon", lock_version }).isValid()).toBe(false);
    }
  });

  it("is no enum label, where the Symbol is", () => {
    expect(() => new Book({ status: ":written" })).toThrow(ArgumentError);
    expect(
      (new Book({ status: Symbol.for("written") }) as unknown as { status: string }).status,
    ).toBe("written");
  });

  it("binds a Symbol by its name", async () => {
    await Topic.create({ title: "fast" });
    const fast = Symbol.for("fast");
    expect(await Topic.where({ title: fast }).count()).toBe(1);
    expect(await Topic.where("title = ?", fast).count()).toBe(1);
    expect(await Topic.where("title = :title", { title: fast }).count()).toBe(1);
    expect(await Topic.where("title = ?", ":fast").count()).toBe(0);
  });
});
