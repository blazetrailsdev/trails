import { Base } from "@blazetrails/activerecord";
import type { PaperTrailModel, VersionsProxy } from "@blazetrails/paper-trail";
import { describe, expectTypeOf, it } from "vitest";

class Post extends Base {
  static {
    this.hasPaperTrail();
  }
}

class Article extends Base {
  static {
    this.hasPaperTrail({ versions: { name: "drafts" }, version: "draft" });
  }
}

const name = String("history");

class Page extends Base {
  static {
    this.hasPaperTrail({ versions: { name } });
  }
}

describe("hasPaperTrail", () => {
  it("adds its members to the model", () => {
    const post = new Post();
    expectTypeOf(post).toExtend<PaperTrailModel>();
    expectTypeOf(post.versions).toEqualTypeOf<VersionsProxy>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'versoins' for a Post
    void post.versoins;
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'paper_trial' for a Post
    void post.paperTrial;
  });

  it("names them by its version and versions options", () => {
    const article = new Article();
    expectTypeOf(article.drafts).toEqualTypeOf<VersionsProxy>();
    expectTypeOf(article.draft).toEqualTypeOf<PaperTrailModel["version"]>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'versions' for an Article
    void article.versions;
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'version' for an Article
    void article.version;
  });

  it("leaves out a member whose name is not a literal", () => {
    const page = new Page();
    expectTypeOf(page.version).toEqualTypeOf<PaperTrailModel["version"]>();
    // @ts-expect-error trails-tsc cannot read the name
    void page.versions;
  });
});
