import { describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Authorship, Book, Person } from "../dummy-app/app/models.js";

import { YAML } from "@blazetrails/ruby-compat/yaml";

function changes(object: unknown): Record<string, unknown> {
  return Object.fromEntries(YAML.load(object as string) as Map<string, unknown>);
}

describe("Book", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe("with :has_many :through", () => {
    it("store version on source <<", async () => {
      const book = await Book.create({ title: "War and Peace" });
      const dostoyevsky = await Person.create({ name: "Dostoyevsky" });
      await Person.create({ name: "Solzhenitsyn" });
      const count = await PaperTrail.Version.count();
      await book.authors.push(dostoyevsky);
      expect((await PaperTrail.Version.count()) - count).toBe(1);
      expect(await (await book.authorships.first())!.versions.first()).toEqualRuby(
        await PaperTrail.Version.last(),
      );
    });

    it("store version on source create", async () => {
      const book = await Book.create({ title: "War and Peace" });
      await Person.create({ name: "Dostoyevsky" });
      await Person.create({ name: "Solzhenitsyn" });
      const count = await PaperTrail.Version.count();
      await book.authors.create({ name: "Tolstoy" });
      expect((await PaperTrail.Version.count()) - count).toBe(2);
      expect([
        await (await PaperTrail.Version.order("id").toArray()).at(-2)!.item,
        await (await PaperTrail.Version.last())!.item,
      ]).toContainExactly(await Person.last(), await Authorship.last());
    });

    it("store version on join destroy", async () => {
      const book = await Book.create({ title: "War and Peace" });
      const dostoyevsky = await Person.create({ name: "Dostoyevsky" });
      await Person.create({ name: "Solzhenitsyn" });
      await book.authors.push(dostoyevsky);
      const count = await PaperTrail.Version.count();
      await (await (await book.authorships.reload()).last())!.destroy();
      expect((await PaperTrail.Version.count()) - count).toBe(1);
      let reified = (await (await PaperTrail.Version.last())!.reify()) as Authorship;
      expect(await reified.book).toEqualRuby(book);
      reified = (await (await PaperTrail.Version.last())!.reify()) as Authorship;
      expect(await reified.author).toEqualRuby(dostoyevsky);
    });

    it("store version on join clear", async () => {
      const book = await Book.create({ title: "War and Peace" });
      const dostoyevsky = await Person.create({ name: "Dostoyevsky" });
      await Person.create({ name: "Solzhenitsyn" });
      await book.authors.push(dostoyevsky);
      const count = await PaperTrail.Version.count();
      await (await book.authorships.reload()).destroyAll();
      expect((await PaperTrail.Version.count()) - count).toBe(1);
      let reified = (await (await PaperTrail.Version.last())!.reify()) as Authorship;
      expect(await reified.book).toEqualRuby(book);
      reified = (await (await PaperTrail.Version.last())!.reify()) as Authorship;
      expect(await reified.author).toEqualRuby(dostoyevsky);
    });
  });

  describe("when a persisted record is updated then destroyed", () => {
    it("has changes", async () => {
      const book = await Book.createBang({ title: "A" });
      expect(changes((await book.versions.last())!.attributes.object_changes)).toEqual({
        id: [null, book.id],
        title: [null, "A"],
      });
      await book.updateBang({ title: "B" });
      expect(changes((await book.versions.last())!.attributes.object_changes)).toEqual({
        title: ["A", "B"],
      });
      await book.destroy();
      expect(changes((await book.versions.last())!.attributes.object_changes)).toEqual({
        id: [book.id, null],
        title: ["B", null],
      });
    });
  });
});
