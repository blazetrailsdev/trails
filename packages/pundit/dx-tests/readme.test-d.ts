import { Base, type AssociationProxy, type Relation } from "@blazetrails/activerecord";
import { ActionController } from "@blazetrails/actionpack";
import { Matchers } from "@blazetrails/pundit/testing/rspec";
import { Authorization, Pundit, type Policy } from "@blazetrails/pundit";
import type { Included } from "@blazetrails/ruby-compat/include";
import { describe, expectTypeOf, it } from "vitest";

class Post extends Base {
  declare title: string;
}
class PostPolicy {
  constructor(
    readonly user: unknown,
    readonly record: Post,
  ) {}
  async isUpdate() {
    return this.record.title !== "";
  }
}

declare const user: Base;
declare const post: Post;
declare const posts: AssociationProxy<Post>;
declare const controller: ActionController.Base & Included<typeof Authorization>;

describe("authorize", () => {
  it("resolves to the record", () => {
    expectTypeOf(controller.authorize(post)).resolves.toHaveProperty("title");
    expectTypeOf(controller.authorize([":admin", post], "isUpdate")).toEqualTypeOf(
      Pundit.authorize(user, post, "isUpdate"),
    );
    expectTypeOf(Pundit.authorize(user, "a", "isShow")).resolves.toEqualTypeOf<"a">();
  });

  it("keeps the members of an association", async () => {
    const authorized = await controller.authorize(posts);
    expectTypeOf(authorized.isLoaded).toEqualTypeOf<boolean>();
    expectTypeOf(authorized.target).toEqualTypeOf<Post[]>();
    expectTypeOf((await Pundit.authorize(user, posts, "isShow")).isLoaded).toEqualTypeOf<boolean>();
  });

  it("takes a policy class, and rejects one that is not a class", () => {
    controller.authorize(post, { policyClass: PostPolicy });
    // @ts-expect-error Ruby calls policy_class.new
    controller.authorize(post, { policyClass: "PostPolicy" });
  });
});

declare class Feed {
  static all(): string[];
}

describe("policyScope", () => {
  it("answers the relation of the model it is given, as the controller's does", () => {
    expectTypeOf(controller.policyScope(Post)).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(Pundit.policyScope(user, Post)).toEqualTypeOf<Relation<Post> | null>();
    expectTypeOf(Pundit.policyScopeBang(user, Post)).toEqualTypeOf<Relation<Post>>();
  });

  it("answers what all returns for a class that is not a model", () => {
    expectTypeOf(Pundit.policyScopeBang(user, Feed)).toEqualTypeOf<string[]>();
  });

  it("reads the model from a namespaced scope", () => {
    expectTypeOf(Pundit.policyScopeBang(user, [":admin", Post])).toEqualTypeOf<Relation<Post>>();
    expectTypeOf(controller.policyScope([":admin", Post])).toEqualTypeOf<Relation<Post>>();
  });
});

describe("policy", () => {
  it("answers promises for its predicates", () => {
    expectTypeOf(controller.policy(post)).toEqualTypeOf<Policy>();
    expectTypeOf(Pundit.policyBang(user, post).isUpdate()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(Pundit.policy(user, post)).toEqualTypeOf<Policy | null>();
  });

  it("answers the class it is given", () => {
    expectTypeOf(Pundit.policyBang<PostPolicy>(user, post).record).toEqualTypeOf<Post>();
  });

  it("requires a user and a record", () => {
    // @ts-expect-error Ruby raises ArgumentError: given 1, expected 2
    Pundit.policy(post);
  });
});

describe("Matchers.setDescription", () => {
  it("types the user and the record", () => {
    Matchers.setDescription((user, record) => {
      expectTypeOf(user).toEqualTypeOf<unknown>();
      return String(record);
    });
    Matchers.setDescription((_user, record: Post) => record.title);
    // @ts-expect-error a description is a String
    Matchers.setDescription((user) => user);
  });
});
