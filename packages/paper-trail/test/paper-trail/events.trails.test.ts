import { afterEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { PaperTrail } from "@blazetrails/paper-trail";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord, Post, Widget } from "../dummy-app/app/models.js";

const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 2));

class AsyncArticle extends ApplicationRecord {
  declare title: string | null;
  declare content: string | null;
  declare abstract: string | null;

  static {
    constSet(TopLevel, "AsyncArticle", this);
    this.tableName = "articles";
    this.hasPaperTrail({
      only: ["content", { abstract: (a: AsyncArticle) => later(a.abstract === "kept") }],
      ignore: [{ content: (a: AsyncArticle) => later(a.content === "ignored") }],
      meta: {
        question: () => later("asked later"),
        action: ":describe",
        title: "describe",
      },
    });
  }

  describe(): Promise<string> {
    return later(`described ${this.content}`);
  }
}

class NamedMetaWidget extends ApplicationRecord {
  static {
    constSet(TopLevel, "NamedMetaWidget", this);
    this.tableName = "widgets";
    this.hasPaperTrail({ meta: { item_type: "mine" } });
  }
}

type Meta = { question: string; action: string; title: string; whodunnit: string | null };

describe("Events", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  afterEach(() => {
    IsolatedExecutionState.delete("paper_trail");
  });

  it("records a version when unless is not callable", async () => {
    for (const condition of [false, ":title"]) {
      class UnlessWidget extends ApplicationRecord {
        static {
          constSet(TopLevel, "UnlessWidget", this);
          this.tableName = "widgets";
          this.hasPaperTrail({ unless: condition as never });
        }
      }
      const widget = await UnlessWidget.create({ name: "a" });
      expect(await (widget as unknown as Widget).versions.count()).toBe(1);
    }
  });

  it("records what an async meta function, method and whodunnit resolve to", async () => {
    PaperTrail.request().whodunnit = () => later("Alice");
    const article = await AsyncArticle.create({ content: "text" });
    const version = (await article.versions.last()) as unknown as Meta;
    expect(version.question).toBe("asked later");
    expect(version.action).toBe("described text");
    expect(version.title).toBe("describe");
    expect(version.whodunnit).toBe("Alice");
  });

  it("awaits an only condition before it decides", async () => {
    const article = await AsyncArticle.create({ content: "text" });
    await article.update({ abstract: "dropped" });
    expect(await article.versions.count()).toBe(1);
    await article.update({ abstract: "kept" });
    expect(await article.versions.count()).toBe(2);
  });

  it("awaits an ignore condition before it decides", async () => {
    const article = await AsyncArticle.create({ content: "text" });
    await article.update({ content: "ignored" });
    expect(await article.versions.count()).toBe(1);
    await article.update({ content: "changed" });
    expect(await article.versions.count()).toBe(2);
  });

  it("refuses metadata named after a version attribute it sets itself", async () => {
    await expect(NamedMetaWidget.create({ name: "x" })).rejects.toThrow(PaperTrail.InvalidOption);
    await expect(NamedMetaWidget.create({ name: "x" })).rejects.toThrow(/item_type/);
  });

  it("leaves no version behind when the save is rolled back", async () => {
    const widget = await Widget.create({ name: "Henry" });
    await expect(
      widget.transaction(
        async () => {
          await widget.updateBang({ name: "Harry" });
          expect(await widget.versions.count()).toBe(2);
          throw new Error("boom");
        },
        { requiresNew: true },
      ),
    ).rejects.toThrow("boom");
    expect(await widget.versions.count()).toBe(1);
    expect((await widget.versions).map((version) => version.event)).toEqual(["create"]);
  });

  it("records nothing on a table without object_changes beyond the object", async () => {
    const post = await Post.create({ title: "a" });
    await post.update({ title: "b" });
    const version = (await post.versions.last())!;
    expect(version.hasAttribute("object_changes")).toBe(false);
    expect(((await version.reify()) as Post).title).toBe("a");
  });
});

class SymbolOnlyArticle extends ApplicationRecord {
  static {
    constSet(TopLevel, "SymbolOnlyArticle", this);
    this.tableName = "articles";
    this.hasPaperTrail({ only: [":title"] });
  }
}

describe("only: with a code-only Symbol", () => {
  it("names the attribute", () => {
    expect(SymbolOnlyArticle.paperTrailOptions!.only).toEqual(["title"]);
  });
});
