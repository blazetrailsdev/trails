import { describe, expect, it } from "vitest";
import { quoteTableName } from "../../support/quote-regex.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Book } from "../../models/book.js";
import { Person } from "../../models/person.js";
import { Topic } from "../../models/topic.js";
import { StatementInvalid } from "../../../lib/errors.js";
import { assertQueriesMatch } from "../../../lib/testing/query-assertions.js";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { Hash } from "@blazetrails/ruby-compat/hash";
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
    const before = await Topic.order("id").ids();
    await assertQueriesMatch(new RegExp(`^SELECT ${regexpEscape(quoted)} FROM`), () =>
      Topic.transaction(async () => await Topic.pluck(text), { requiresNew: true }).catch((error) =>
        expect(error).toBeInstanceOf(StatementInvalid),
      ),
    );
    expect(await Topic.order("id").ids()).toEqual(before);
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

  it("does not stop a code-only Symbol from naming an attribute", async () => {
    const topic = await Topic.create({ title: "fast" });
    expect(Topic.typeForAttribute(":title")).toBe(Topic.typeForAttribute("title"));
    expect(Topic.columnForAttribute(":title").name).toBe("title");
    expect(topic.isSavedChangeToAttribute(":title")).toBe(true);
    expect(topic.attributePreviouslyChanged(":title")).toBe(true);
    topic.title = "slow";
    expect(topic.attributeChanged(":title")).toBe(true);
    expect(topic.isWillSaveChangeToAttribute(":title")).toBe(true);
    topic.restoreAttributes([":title"]);
    expect(topic.title).toBe("fast");
    expect(topic.isChanged).toBe(false);
  });

  it("does not stop a code-only Symbol from naming an updateOnly column", async () => {
    const book = await Book.create({ name: "old", format: "paper" });
    const row = { id: book.id, name: "new", format: "ebook" };
    await Book.upsertAll([row], { updateOnly: ":name" });
    await book.reload();
    expect([book.name, book.format]).toEqual(["new", "paper"]);
  });

  it("assigns attributes from a Hash with Symbol keys", () => {
    const attributes = new Hash().set(Symbol.for("title"), "fast");
    expect(new Topic(attributes as never).title).toBe("fast");
  });

  it("queries and creates from a Hash with Symbol keys", async () => {
    const slow = () => new Hash().set(Symbol.for("title"), "slow") as never;
    const topic = await Topic.create({ title: "slow" });
    expect(Topic.where(slow()).toSql()).toBe(Topic.where({ title: "slow" }).toSql());
    expect((await Topic.findBy(slow()))?.id).toBe(topic.id);
    expect((await Topic.findOrCreateBy(slow()))?.id).toBe(topic.id);
    expect((await Topic.createWith(slow()).create()).title).toBe("slow");
    await Topic.insertAll([slow()]);
    expect(await Topic.where({ title: "slow" }).count()).toBe(3);
  });
});
