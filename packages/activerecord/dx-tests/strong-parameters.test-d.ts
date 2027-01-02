import { describe, it, expectTypeOf } from "vitest";
import { ActiveRecord, Base, CollectionProxy, type Relation } from "@blazetrails/activerecord";
import { ActionController } from "@blazetrails/actionpack";

type HasOneAssociation = InstanceType<typeof ActiveRecord.Associations.HasOneAssociation>;

class Post extends Base {
  declare title: string;
}

class Author extends Base {
  declare posts: CollectionProxy<Post>;
}

const params = new ActionController.Parameters({ title: "Hello" }).permitBang();

describe("mass assignment DX — a permitted ActionController::Parameters", () => {
  it("is accepted by Relation#new, Relation#create and Base.create with no cast", () => {
    expectTypeOf(Post.where({ title: "x" }).new(params)).toEqualTypeOf<Post>();
    expectTypeOf(Post.where({ title: "x" }).create(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.create(params)).resolves.toEqualTypeOf<Post>();
  });

  it("is accepted by the finders of a model, a relation and an association with no cast", () => {
    const author = new Author();
    const posts = Post.where({ title: "x" });
    expectTypeOf(posts.findBy(params)).resolves.toEqualTypeOf<Post | null>();
    expectTypeOf(posts.findByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(posts.findOrInitializeBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(posts.findOrCreateBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(posts.findOrCreateByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(posts.where(params)).toEqualTypeOf(posts.where({ title: "x" }));
    expectTypeOf(author.posts.findBy(params)).resolves.toEqualTypeOf<Post | null>();
    expectTypeOf(author.posts.findByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(author.posts.findOrInitializeBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(author.posts.findOrCreateBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(author.posts.findOrCreateByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(author.posts.where(params)).toEqualTypeOf(author.posts.where({ title: "x" }));
    expectTypeOf(Post.findBy(params)).resolves.toEqualTypeOf<Post | null>();
    expectTypeOf(Post.findByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.findOrInitializeBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.findOrCreateBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.findOrCreateByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.createOrFindBy(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.createOrFindByBang(params)).resolves.toEqualTypeOf<Post>();
    expectTypeOf(Post.where(params)).toEqualTypeOf<Relation<Post>>();
  });

  it("is accepted by a collection build and a has-one build with no cast", () => {
    const author = new Author();
    expectTypeOf(author.posts.build(params)).toEqualTypeOf<Post>();
    const profile = author.association("profile") as HasOneAssociation;
    expectTypeOf(profile.build(params)).toEqualTypeOf<Base | null | Promise<Base | null>>();
  });
});
