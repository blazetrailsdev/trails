import { beforeEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { PaperTrail } from "@blazetrails/paper-trail";
import { Article } from "../dummy-app/app/models.js";

interface ArticleVersion {
  answer: number | null;
  question: string | null;
  article_id: number | null;
  action: string | null;
  title: string | null;
}

function load(string: unknown): Record<string, unknown> {
  return Object.fromEntries(PaperTrail.serializer.load(string as string) as Map<string, unknown>);
}

describe("Article", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  describe(".create", () => {
    it("also creates a version record", async () => {
      await expect(() => Article.create()).toChange(() => PaperTrail.Version.count(), { by: 1 });
    });
  });

  describe("when updating an ignored column", () => {
    it("not change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ title: "My first title" });
      expect(await PaperTrail.Version.count()).toBe(1);
    });
  });

  describe("when updating an ignored column with truly Proc", () => {
    it("not change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ abstract: "ignore abstract" });
      expect(await PaperTrail.Version.count()).toBe(1);
    });
  });

  describe("when updating an ignored column with falsy Proc", () => {
    it("change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ abstract: "do not ignore abstract!" });
      expect(await PaperTrail.Version.count()).toBe(2);
    });
  });

  describe("when updating an ignored column, ignored with truly Proc and a selected column", () => {
    it("change the number of versions", async () => {
      const article = await Article.create();
      await article.update({
        title: "My first title",
        content: "Some text here.",
        abstract: "ignore abstract",
      });
      expect(await PaperTrail.Version.count()).toBe(2);
      expect(await article.versions.size()).toBe(2);
    });

    it("have stored only non-ignored attributes", async () => {
      const article = await Article.create();
      await article.update({
        title: "My first title",
        content: "Some text here.",
        abstract: "ignore abstract",
      });
      const expected = { content: [null, "Some text here."] };
      expect((await (await article.versions.last())!.changeset())!.toHash()).toEqual(expected);
    });
  });

  describe("when updating an ignored column, ignored with falsy Proc and a selected column", () => {
    it("change the number of versions", async () => {
      const article = await Article.create();
      await article.update({
        title: "My first title",
        content: "Some text here.",
        abstract: "do not ignore abstract",
      });
      expect(await PaperTrail.Version.count()).toBe(2);
      expect(await article.versions.size()).toBe(2);
    });

    it("stores only non-ignored attributes", async () => {
      const article = await Article.create();
      await article.update({
        title: "My first title",
        content: "Some text here.",
        abstract: "do not ignore abstract",
      });
      const expected = {
        content: [null, "Some text here."],
        abstract: [null, "do not ignore abstract"],
      };
      expect((await (await article.versions.last())!.changeset())!.toHash()).toEqual(expected);
    });
  });

  describe("when updating a selected column", () => {
    it("change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ content: "Some text here." });
      expect(await PaperTrail.Version.count()).toBe(2);
      expect(await article.versions.size()).toBe(2);
    });
  });

  describe("when updating a non-ignored and non-selected column", () => {
    it("not change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ abstract: "Other abstract" });
      expect(await PaperTrail.Version.count()).toBe(1);
    });
  });

  describe("when updating a skipped column", () => {
    it("not change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ file_upload: "Your data goes here" });
      expect(await PaperTrail.Version.count()).toBe(1);
    });
  });

  describe("when updating a skipped column and a selected column", () => {
    it("change the number of versions", async () => {
      const article = await Article.create();
      await article.update({ file_upload: "Your data goes here", content: "Some text here." });
      expect(await PaperTrail.Version.count()).toBe(2);
    });

    it("show the new version in the model's `versions` association", async () => {
      const article = await Article.create();
      await article.update({ file_upload: "Your data goes here", content: "Some text here." });
      expect(await article.versions.size()).toBe(2);
    });

    it("have stored only non-skipped attributes", async () => {
      const article = await Article.create();
      await article.update({ file_upload: "Your data goes here", content: "Some text here." });
      expect((await (await article.versions.last())!.changeset())!.toHash()).toEqual({
        content: [null, "Some text here."],
      });
    });

    describe("when updated again", () => {
      it("have removed the skipped attributes when saving the previous version", async () => {
        const article = await Article.create();
        await article.update({ file_upload: "Your data goes here", content: "Some text here." });
        await article.update({ file_upload: "More data goes here", content: "More text here." });
        const oldArticle = await article.versions.last();
        expect(load(oldArticle!.object).file_upload).toBeUndefined();
      });

      it("have kept the non-skipped attributes in the previous version", async () => {
        const article = await Article.create();
        await article.update({ file_upload: "Your data goes here", content: "Some text here." });
        await article.update({ file_upload: "More data goes here", content: "More text here." });
        const oldArticle = await article.versions.last();
        expect(load(oldArticle!.object).content).toBe("Some text here.");
      });
    });
  });

  describe("#destroy", () => {
    it("creates a version record", async () => {
      const article = await Article.create();
      await article.destroy();
      expect(await PaperTrail.Version.count()).toBe(2);
      expect(await article.versions.size()).toBe(2);
      expect((await article.versions).map((v) => v.event)).toContainExactly("create", "destroy");
    });
  });

  describe("with an item", () => {
    const initialTitle = "Foobar";
    let article: Article;

    beforeEach(async () => {
      await Article.loadSchema();
      article = new Article({ title: initialTitle });
    });

    describe("when it is created", () => {
      beforeEach(async () => {
        await article.save();
      });

      it("store fixed meta data", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).answer).toBe(42);
      });

      it("store dynamic meta data which is independent of the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).question).toBe(
          "31 + 11 = 42",
        );
      });

      it("store dynamic meta data which depends on the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).article_id).toBe(
          article.id,
        );
      });

      it("store dynamic meta data based on a method of the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).action).toBe(
          article.actionDataProviderMethod(),
        );
      });

      it("store dynamic meta data based on an attribute of the item at creation", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).title).toBe(
          initialTitle,
        );
      });
    });

    describe("when it is created, then updated", () => {
      beforeEach(async () => {
        await article.save();
        await article.updateBang({ content: "Better text.", title: "Rhubarb" });
      });

      it("store fixed meta data", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).answer).toBe(42);
      });

      it("store dynamic meta data which is independent of the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).question).toBe(
          "31 + 11 = 42",
        );
      });

      it("store dynamic meta data which depends on the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).article_id).toBe(
          article.id,
        );
      });

      it("store dynamic meta data based on an attribute of the item prior to the update", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).title).toBe(
          initialTitle,
        );
      });
    });

    describe("when it is created, then destroyed", () => {
      beforeEach(async () => {
        await article.save();
        await article.destroy();
      });

      it("store fixed metadata", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).answer).toBe(42);
      });

      it("store dynamic metadata which is independent of the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).question).toBe(
          "31 + 11 = 42",
        );
      });

      it("store dynamic metadata which depends on the item", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).article_id).toBe(
          article.id,
        );
      });

      it("store dynamic metadata based on attribute of item prior to destruction", async () => {
        expect(((await article.versions.last()) as unknown as ArticleVersion).title).toBe(
          initialTitle,
        );
      });
    });
  });
});
