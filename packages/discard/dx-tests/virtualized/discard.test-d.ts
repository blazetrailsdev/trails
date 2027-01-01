import { Base, type Relation } from "@blazetrails/activerecord";
import { defineModule, include, included } from "@blazetrails/activesupport";
import { Discard } from "@blazetrails/discard";
import { describe, expectTypeOf, it } from "vitest";

export class Post extends Base {
  static {
    include(this, Discard.Model);
    this.discardColumn = "deleted_at";
    this.belongsTo("author");
    this.defaultScope(function () {
      return this.kept();
    });
    this.beforeDiscard((post) => expectTypeOf(post).toEqualTypeOf<Post>());
    this.aroundDiscard(async (_post, block) => void (await block()));
    this.afterDiscard((post) => post.touch());
    this.beforeUndiscard((post) => post.touch());
    this.aroundUndiscard(async (_post, block) => void (await block()));
    this.afterUndiscard((post) => post.touch());
  }
}

export class Draft extends Post {}

export class Author extends Base {
  static {
    this.hasMany("posts");
  }
}

export class Comment extends Base {
  declare static discardColumn: "removed_at";
  declare discardColumn: "removed_at";
  declare static afterDiscard: (method: ":touch") => void;

  static {
    include(this, Discard.Model);
    this.afterDiscard(":touch");
  }

  isKept(): true {
    return true;
  }
}

const Archivable = defineModule({
  [included](base: typeof Base) {
    include(base, Discard.Model);
  },
});

export class Photo extends Base {
  static {
    include(this, Archivable);
  }
}

export class Tag extends Base {}
include(Tag, Discard.Model);

describe("Discard::Model", () => {
  it("types the members it adds to a record", () => {
    const post = new Post();
    expectTypeOf(post.discard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(post.discardBang()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(post.undiscard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(post.undiscardBang()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(post.isDiscarded()).toEqualTypeOf<boolean>();
    expectTypeOf(post.isUndiscarded()).toEqualTypeOf<boolean>();
    expectTypeOf(post.isKept()).toEqualTypeOf<boolean>();
    expectTypeOf(post.discardColumn).toEqualTypeOf<string>();
    post.discardColumn = "removed_at";
    expectTypeOf(post.isDiscardColumn()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'discard' for an Author
    void new Author().discard();
  });

  it("types the scopes and class methods it adds to a model", () => {
    expectTypeOf(Post.kept()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.undiscarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.discarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.withDiscarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(Post.discardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(Post.undiscardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(Post.undiscardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(Post.discardColumn).toEqualTypeOf<string>();
    expectTypeOf(Post.isDiscardColumn()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'kept' for class Author
    void Author.kept();
  });

  it("types the scopes and bulk methods on a relation", () => {
    const posts = Post.where({ id: 1 });
    expectTypeOf(posts.kept()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(posts.undiscarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(posts.discarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(posts.withDiscarded().discarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(posts.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.discardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.undiscardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.undiscardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(new Author().posts.kept()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(new Author().posts.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'discard_all'
    void Author.where({ id: 1 }).discardAll();
  });

  it("types them on a subclass of the model", () => {
    expectTypeOf(new Draft().discard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(Draft.kept()).toEqualTypeOf<Relation<Draft>>();
    expectTypeOf(Draft.discardAll()).toEqualTypeOf<Promise<Draft[]>>();
  });

  it("leaves a member the model declares to the model", () => {
    expectTypeOf(Comment.discardColumn).toEqualTypeOf<"removed_at">();
    expectTypeOf(new Comment().discardColumn).toEqualTypeOf<"removed_at">();
    expectTypeOf(new Comment().isDiscardColumn()).toEqualTypeOf<boolean>();
    expectTypeOf(Comment.afterDiscard).toEqualTypeOf<(method: ":touch") => void>();
    expectTypeOf(new Comment().isKept()).toEqualTypeOf<true>();
    expectTypeOf(new Comment().discard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(Comment.kept()).toEqualTypeOf<Relation<Comment>>();
  });

  it("types them on a model that includes it through a concern or after its class", () => {
    expectTypeOf(new Photo().discard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(Photo.where({ id: 1 }).kept()).toEqualTypeOf<Relation<Photo>>();
    expectTypeOf(new Tag().discard()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(Tag.where({ id: 1 }).kept()).toEqualTypeOf<Relation<Tag>>();
  });

  it("types its errors", () => {
    const error = new Discard.RecordNotDiscarded("Failed to discard the record", new Post());
    expectTypeOf(error).toExtend<Error>();
    expectTypeOf(error.record).toEqualTypeOf<unknown>();
    expectTypeOf(Discard.VERSION).toExtend<string>();
  });
});
