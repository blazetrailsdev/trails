import { Base, type Relation, type ScopeMethod, type ScopeOn } from "@blazetrails/activerecord";
import { include, type Included } from "@blazetrails/activesupport";
import { Discard, type ClassMethods, type Model } from "@blazetrails/discard";
import { describe, expectTypeOf, it } from "vitest";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Post extends Included<Model> {}

export class Post extends Base {
  declare static kept: ScopeMethod<Post>;
  declare static discarded: ScopeMethod<Post>;
  declare static discardAll: typeof ClassMethods.discardAll;
  declare static discardColumn: string;
  declare static afterDiscard: typeof Base.afterSave;

  static {
    include(this, Discard.Model);
    this.discardColumn = "deleted_at";
    this.belongsTo("author");
    this.afterDiscard((post) => post.touch());
  }
}

export class Author extends Base {
  static {
    this.hasMany("posts");
  }
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends Base> {
    kept: ScopeOn<T, Post>;
  }
}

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
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'discard' for an Author
    void new Author().discard();
  });

  it("types the scopes and class methods the model declares", () => {
    expectTypeOf(Post.kept()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.discarded()).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Post.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(Post.where({ id: 1 }).kept()).toEqualTypeOf<Relation<Post>>();
    // @ts-expect-error the README has the model declare each class method it uses
    void Post.undiscardAll();
  });

  it("types the bulk methods on a relation of a model that includes it", () => {
    const posts = Post.where({ id: 1 });
    expectTypeOf(posts.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.discardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.undiscardAll()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(posts.undiscardAllBang()).toEqualTypeOf<Promise<Post[]>>();
    expectTypeOf(new Author().posts.discardAll()).toEqualTypeOf<Promise<Post[]>>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'discard_all'
    void Author.where({ id: 1 }).discardAll();
  });

  it("types its errors", () => {
    const error = new Discard.RecordNotDiscarded("Failed to discard the record", new Post());
    expectTypeOf(error).toExtend<Error>();
    expectTypeOf(error.record).toEqualTypeOf<unknown>();
    expectTypeOf(Discard.VERSION).toExtend<string>();
  });
});
