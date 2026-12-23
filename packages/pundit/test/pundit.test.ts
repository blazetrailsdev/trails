import { Hash } from "@blazetrails/ruby-compat/hash";
import { include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import type {} from "@blazetrails/vitest-matchers";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  InvalidConstructorError,
  NotAuthorizedError,
  NotDefinedError,
  Pundit,
} from "../lib/pundit.js";
import { double } from "./spec-helper.js";
import { CustomCache } from "./support/lib/custom-cache.js";
import { InstanceTracking } from "./support/lib/instance-tracking.js";
import {
  Article,
  ArticleTag,
  ArtificialBlog,
  AvatarFourFiveSix,
  Comment,
  CommentFourFiveSix,
  CommentScope,
  CommentsRelation,
  Customer,
  DefaultScopeContainsError,
  Post,
  PostFourFiveSix,
  TagFourFiveSix,
  Wiki,
} from "./support/models.js";
import {
  CriteriaPolicy,
  NilClassPolicy,
  PostPolicy,
  Project,
  ProjectOneTwoThree,
  PublicationPolicy,
} from "./support/policies.js";

interface AnyPolicy {
  user: unknown;
  record: unknown;
  post: unknown;
  comment: unknown;
  criteria: unknown;
  blog: unknown;
  tag: unknown;
}

type RaisedError = Omit<NotAuthorizedError, "policy"> & { policy: AnyPolicy };

async function raised(promise: Promise<unknown>): Promise<RaisedError> {
  try {
    await promise;
  } catch (e) {
    return e as RaisedError;
  }
  throw new RuntimeError("expected an error");
}

describe("Pundit", () => {
  let user: unknown;
  let post: Post;
  let customerPost: InstanceType<typeof Customer.Post>;
  let postFourFiveSix: PostFourFiveSix;
  let comment: Comment;
  let commentFourFiveSix: CommentFourFiveSix;
  let article: Article;
  let artificialBlog: ArtificialBlog;
  let articleTag: ArticleTag;
  let commentsRelation: CommentsRelation;
  let emptyCommentsRelation: CommentsRelation;
  let tagFourFiveSix: InstanceType<typeof TagFourFiveSix>;
  let avatarFourFiveSix: InstanceType<typeof AvatarFourFiveSix>;
  let wiki: Wiki;

  beforeEach(() => {
    user = double();
    post = new Post(user);
    customerPost = new Customer.Post(user);
    postFourFiveSix = new PostFourFiveSix(user);
    comment = new Comment();
    commentFourFiveSix = new CommentFourFiveSix();
    article = new Article();
    artificialBlog = new ArtificialBlog();
    articleTag = new ArticleTag();
    commentsRelation = new CommentsRelation({ empty: false });
    emptyCommentsRelation = new CommentsRelation({ empty: true });
    tagFourFiveSix = new TagFourFiveSix(user);
    avatarFourFiveSix = new AvatarFourFiveSix();
    wiki = new Wiki();
  });

  const policyFor = (record: unknown): AnyPolicy => Pundit.policy(user, record) as AnyPolicy;
  const policyBangFor = (record: unknown): AnyPolicy =>
    Pundit.policyBang(user, record) as AnyPolicy;

  describe(".authorize", () => {
    it("infers the policy and authorizes based on it", async () => {
      expect(await Pundit.authorize(user, post, "isUpdate")).toBeTruthy();
    });

    it("returns the record on successful authorization", async () => {
      expect(await Pundit.authorize(user, post, "isUpdate")).toBe(post);
    });

    it("returns the record when passed record with namespace ", async () => {
      expect(await Pundit.authorize(user, [":project", comment], "isUpdate")).toBe(comment);
    });

    it("returns the record when passed record with nested namespace ", async () => {
      expect(await Pundit.authorize(user, [":project", ":admin", comment], "isUpdate")).toBe(
        comment,
      );
    });

    it("returns the policy name symbol when passed record with headless policy", async () => {
      expect(await Pundit.authorize(user, ":publication", "isCreate")).toBe(":publication");
    });

    it("returns the class when passed record not a particular instance", async () => {
      expect(await Pundit.authorize(user, Post, "isShow")).toBe(Post);
    });

    it("works with anonymous class policies", async () => {
      expect(await Pundit.authorize(user, articleTag, "isShow")).toBeTruthy();
      await expect(Pundit.authorize(user, articleTag, "isDestroy")).rejects.toThrow(
        NotAuthorizedError,
      );
    });

    it("raises an error with the policy, query and record", async () => {
      const authorizing = Pundit.authorize(user, post, "isDestroy");
      await expect(authorizing).rejects.toThrow(
        new NotAuthorizedError({
          message: "not allowed to PostPolicy#isDestroy this Post",
          query: "isDestroy",
          record: post,
          policy: new PostPolicy(user, post),
        }),
      );
      const error = await raised(authorizing);
      expect(error.query).toBe("isDestroy");
      expect(error.record).toBe(post);
      expect(error.policy).toMatchObject({ user, record: post });
      expect(error.policy).toBeInstanceOf(PostPolicy);
    });

    it("raises an error with the policy, query and record when the record is namespaced", async () => {
      const authorizing = Pundit.authorize(user, [":project", ":admin", comment], "isDestroy");
      await expect(authorizing).rejects.toThrow(
        new NotAuthorizedError({
          message: "not allowed to Project::Admin::CommentPolicy#isDestroy this Comment",
          query: "isDestroy",
          record: comment,
          policy: new Project.Admin.CommentPolicy(user, comment),
        }),
      );
      const error = await raised(authorizing);
      expect(error.query).toBe("isDestroy");
      expect(error.record).toBe(comment);
      expect(error.policy).toMatchObject({ user, record: comment });
      expect(error.policy).toBeInstanceOf(Project.Admin.CommentPolicy);
    });

    it("raises an error with the policy, query and the class name when a Class is given", async () => {
      const authorizing = Pundit.authorize(user, Post, "isDestroy");
      await expect(authorizing).rejects.toThrow(
        new NotAuthorizedError({
          message: "not allowed to PostPolicy#isDestroy Post",
          query: "isDestroy",
          record: Post,
          policy: new PostPolicy(user, Post),
        }),
      );
      const error = await raised(authorizing);
      expect(error.query).toBe("isDestroy");
      expect(error.record).toBe(Post);
      expect(error.policy).toMatchObject({ user, record: Post });
      expect(error.policy).toBeInstanceOf(PostPolicy);
    });

    it("raises an error with a invalid policy constructor", async () => {
      await expect(Pundit.authorize(user, wiki, "isUpdate")).rejects.toThrow(
        new InvalidConstructorError("Invalid #<WikiPolicy> constructor is called"),
      );
    });

    describe("when passed a policy class", () => {
      it("uses the passed policy class", async () => {
        expect(
          await Pundit.authorize(user, post, "isCreate", { policyClass: PublicationPolicy }),
        ).toBeTruthy();
      });

      it("doesn't cache the policy class", async () => {
        const cache = new Hash<unknown, unknown>();
        await expect(async () => {
          await Pundit.authorize(user, post, "isCreate", { policyClass: PublicationPolicy, cache });
          await Pundit.authorize(user, post, "isCreate", { policyClass: PublicationPolicy, cache });
        }).toChange(() => InstanceTracking.instances(PublicationPolicy), { by: 2 });
      });
    });

    describe("when passed a policy class while simultaenously passing a namespace", () => {
      afterEach(() => {
        delete (PublicationPolicy as { new?: unknown }).new;
      });

      it("uses the passed policy class", async () => {
        const stub = vi.fn((...args: [unknown, unknown]) => new PublicationPolicy(...args));
        Object.assign(PublicationPolicy, { new: stub });
        expect(
          await Pundit.authorize(user, [":project", comment], "isCreate", {
            policyClass: PublicationPolicy,
          }),
        ).toBeTruthy();
        expect(stub).toHaveBeenCalledExactlyOnceWith(user, comment);
      });
    });

    describe("when passed an explicit cache", () => {
      it("uses the hash assignment interface on the cache", async () => {
        const customCache = new CustomCache();

        await Pundit.authorize(user, post, "isUpdate", { cache: customCache });

        expect([...customCache.toH()]).toMatchObject([[post, expect.any(PostPolicy)]]);
      });
    });
  });

  describe(".policy_scope", () => {
    it("returns an instantiated policy scope given a plain model class", () => {
      expect(Pundit.policyScope(user, Post)).toBe(":published");
    });

    it("returns an instantiated policy scope given an active model class", () => {
      expect(Pundit.policyScope(user, Comment)).toEqual(new CommentScope(Comment));
    });

    it("returns an instantiated policy scope given an active record relation", () => {
      expect(Pundit.policyScope(user, commentsRelation)).toEqual(
        new CommentScope(commentsRelation),
      );
    });

    it("returns an instantiated policy scope given an empty active record relation", () => {
      expect(Pundit.policyScope(user, emptyCommentsRelation)).toEqual(
        new CommentScope(emptyCommentsRelation),
      );
    });

    it("returns an instantiated policy scope given an array of a symbol and plain model class", () => {
      expect(Pundit.policyScope(user, [":project", Post])).toBe(":read");
    });

    it("returns an instantiated policy scope given an array of a symbol and active model class", () => {
      expect(Pundit.policyScope(user, [":project", Comment])).toBe(Comment);
    });

    it("returns nil if the given policy scope can't be found", () => {
      expect(Pundit.policyScope(user, Article)).toBeNull();
    });

    it("raises an exception if nil object given", () => {
      expect(() => Pundit.policyScope(user, null)).toThrow(NotDefinedError);
    });

    it("raises an error with a invalid policy scope constructor", () => {
      expect(() => Pundit.policyScope(user, Wiki)).toThrow(
        new InvalidConstructorError("Invalid #<WikiPolicy::Scope> constructor is called"),
      );
    });

    it("raises an original error with a policy scope that contains error", () => {
      expect(() => Pundit.policyScope(user, DefaultScopeContainsError)).toThrow(
        new RuntimeError("This is an arbitrary error that should bubble up"),
      );
    });
  });

  describe(".policy_scope!", () => {
    it("returns an instantiated policy scope given a plain model class", () => {
      expect(Pundit.policyScopeBang(user, Post)).toBe(":published");
    });

    it("returns an instantiated policy scope given an active model class", () => {
      expect(Pundit.policyScopeBang(user, Comment)).toEqual(new CommentScope(Comment));
    });

    it("throws an exception if the given policy scope can't be found", () => {
      expect(() => Pundit.policyScopeBang(user, Article)).toThrow(NotDefinedError);
    });

    it("throws an exception if the given policy scope can't be found", () => {
      expect(() => Pundit.policyScopeBang(user, ArticleTag)).toThrow(NotDefinedError);
    });

    it("throws an exception if the given policy scope is nil", () => {
      expect(() => Pundit.policyScopeBang(user, null)).toThrow(
        new NotDefinedError("Cannot scope NilClass"),
      );
    });

    it("returns an instantiated policy scope given an array of a symbol and plain model class", () => {
      expect(Pundit.policyScopeBang(user, [":project", Post])).toBe(":read");
    });

    it("returns an instantiated policy scope given an array of a symbol and active model class", () => {
      expect(Pundit.policyScopeBang(user, [":project", Comment])).toBe(Comment);
    });

    it("raises an error with a invalid policy scope constructor", () => {
      expect(() => Pundit.policyScope(user, Wiki)).toThrow(
        new InvalidConstructorError("Invalid #<WikiPolicy::Scope> constructor is called"),
      );
    });
  });

  describe(".policy", () => {
    it("returns an instantiated policy given a plain model instance", () => {
      const policy = policyFor(post);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(post);
    });

    it("returns an instantiated policy given an active model instance", () => {
      const policy = policyFor(comment);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(comment);
    });

    it("returns an instantiated policy given a plain model class", () => {
      const policy = policyFor(Post);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(Post);
    });

    it("returns an instantiated policy given an active model class", () => {
      const policy = policyFor(Comment);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(Comment);
    });

    it("returns an instantiated policy given a symbol", () => {
      const policy = policyFor(":criteria");
      expect(policy.constructor).toBe(CriteriaPolicy);
      expect(policy.user).toBe(user);
      expect(policy.criteria).toBe(":criteria");
    });

    it("returns an instantiated policy given an array of symbols", () => {
      const policy = policyFor([":project", ":criteria"]);
      expect(policy.constructor).toBe(Project.CriteriaPolicy);
      expect(policy.user).toBe(user);
      expect(policy.criteria).toBe(":criteria");
    });

    it("returns an instantiated policy given an array of a symbol and plain model instance", () => {
      const policy = policyFor([":project", post]);
      expect(policy.constructor).toBe(Project.PostPolicy);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(post);
    });

    it("returns an instantiated policy given an array of a symbol and a model instance with policy_class override", () => {
      const policy = policyFor([":project", customerPost]);
      expect(policy.constructor).toBe(Project.PostPolicy);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(customerPost);
    });

    it("returns an instantiated policy given an array of a symbol and an active model instance", () => {
      const policy = policyFor([":project", comment]);
      expect(policy.constructor).toBe(Project.CommentPolicy);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(comment);
    });

    it("returns an instantiated policy given an array of a symbol and a plain model class", () => {
      const policy = policyFor([":project", Post]);
      expect(policy.constructor).toBe(Project.PostPolicy);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(Post);
    });

    it("raises an error with a invalid policy constructor", () => {
      expect(() => Pundit.policy(user, Wiki)).toThrow(
        new InvalidConstructorError("Invalid #<WikiPolicy> constructor is called"),
      );
    });

    it("returns an instantiated policy given an array of a symbol and an active model class", () => {
      const policy = policyFor([":project", Comment]);
      expect(policy.constructor).toBe(Project.CommentPolicy);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(Comment);
    });

    it("returns an instantiated policy given an array of a symbol and a class with policy_class override", () => {
      const policy = policyFor([":project", Customer.Post]);
      expect(policy.constructor).toBe(Project.PostPolicy);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(Customer.Post);
    });

    it("returns correct policy class for an array of a multi-word symbols", () => {
      const policy = policyFor([":project_one_two_three", ":criteria_four_five_six"]);
      expect(policy.constructor).toBe(ProjectOneTwoThree.CriteriaFourFiveSixPolicy);
    });

    it("returns correct policy class for an array of a multi-word symbol and a multi-word plain model instance", () => {
      const policy = policyFor([":project_one_two_three", postFourFiveSix]);
      expect(policy.constructor).toBe(ProjectOneTwoThree.PostFourFiveSixPolicy);
    });

    it("returns correct policy class for an array of a multi-word symbol and a multi-word active model instance", () => {
      const policy = policyFor([":project_one_two_three", commentFourFiveSix]);
      expect(policy.constructor).toBe(ProjectOneTwoThree.CommentFourFiveSixPolicy);
    });

    it("returns correct policy class for an array of a multi-word symbol and a multi-word plain model class", () => {
      const policy = policyFor([":project_one_two_three", PostFourFiveSix]);
      expect(policy.constructor).toBe(ProjectOneTwoThree.PostFourFiveSixPolicy);
    });

    it("returns correct policy class for an array of a multi-word symbol and a multi-word active model class", () => {
      const policy = policyFor([":project_one_two_three", CommentFourFiveSix]);
      expect(policy.constructor).toBe(ProjectOneTwoThree.CommentFourFiveSixPolicy);
    });

    it("returns correct policy class for a multi-word scoped plain model class", () => {
      const policy = policyFor(TagFourFiveSix);
      expect(policy.constructor).toBe(ProjectOneTwoThree.TagFourFiveSixPolicy);
    });

    it("returns correct policy class for a multi-word scoped plain model instance", () => {
      const policy = policyFor(tagFourFiveSix);
      expect(policy.constructor).toBe(ProjectOneTwoThree.TagFourFiveSixPolicy);
    });

    it("returns correct policy class for a multi-word scoped active model class", () => {
      const policy = policyFor(AvatarFourFiveSix);
      expect(policy.constructor).toBe(ProjectOneTwoThree.AvatarFourFiveSixPolicy);
    });

    it("returns correct policy class for a multi-word scoped active model instance", () => {
      const policy = policyFor(avatarFourFiveSix);
      expect(policy.constructor).toBe(ProjectOneTwoThree.AvatarFourFiveSixPolicy);
    });

    it("returns nil if the given policy can't be found", () => {
      expect(Pundit.policy(user, article)).toBeNull();
      expect(Pundit.policy(user, Article)).toBeNull();
    });

    it("returns the specified NilClassPolicy for nil", () => {
      expect(Pundit.policy(user, null)).toBeInstanceOf(NilClassPolicy);
    });

    describe("with .policy_class set on the model", () => {
      it("returns an instantiated policy given a plain model instance", () => {
        const policy = policyFor(artificialBlog);
        expect(policy.user).toBe(user);
        expect(policy.blog).toBe(artificialBlog);
      });

      it("returns an instantiated policy given a plain model class", () => {
        const policy = policyFor(ArtificialBlog);
        expect(policy.user).toBe(user);
        expect(policy.blog).toBe(ArtificialBlog);
      });

      it("returns an instantiated policy given a plain model instance providing an anonymous class", () => {
        const policy = policyFor(articleTag);
        expect(policy.user).toBe(user);
        expect(policy.tag).toBe(articleTag);
      });

      it("returns an instantiated policy given a plain model class providing an anonymous class", () => {
        const policy = policyFor(ArticleTag);
        expect(policy.user).toBe(user);
        expect(policy.tag).toBe(ArticleTag);
      });
    });
  });

  describe(".policy!", () => {
    it("returns an instantiated policy given a plain model instance", () => {
      const policy = policyBangFor(post);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(post);
    });

    it("returns an instantiated policy given an active model instance", () => {
      const policy = policyBangFor(comment);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(comment);
    });

    it("returns an instantiated policy given a plain model class", () => {
      const policy = policyBangFor(Post);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(Post);
    });

    it("returns an instantiated policy given an active model class", () => {
      const policy = policyBangFor(Comment);
      expect(policy.user).toBe(user);
      expect(policy.comment).toBe(Comment);
    });

    it("returns an instantiated policy given a symbol", () => {
      const policy = policyBangFor(":criteria");
      expect(policy.constructor).toBe(CriteriaPolicy);
      expect(policy.user).toBe(user);
      expect(policy.criteria).toBe(":criteria");
    });

    it("returns an instantiated policy given an array of symbols", () => {
      const policy = policyBangFor([":project", ":criteria"]);
      expect(policy.constructor).toBe(Project.CriteriaPolicy);
      expect(policy.user).toBe(user);
      expect(policy.criteria).toBe(":criteria");
    });

    it("throws an exception if the given policy can't be found", () => {
      expect(() => Pundit.policyBang(user, article)).toThrow(NotDefinedError);
      expect(() => Pundit.policyBang(user, Article)).toThrow(NotDefinedError);
    });

    it("returns the specified NilClassPolicy for nil", () => {
      expect(Pundit.policyBang(user, null)).toBeInstanceOf(NilClassPolicy);
    });

    it("raises an error with a invalid policy constructor", () => {
      expect(() => Pundit.policy(user, Wiki)).toThrow(
        new InvalidConstructorError("Invalid #<WikiPolicy> constructor is called"),
      );
    });
  });

  describe(".included", () => {
    it("includes Authorization module", async () => {
      const klass = class {};

      await expect(() => include(klass, Pundit)).toOutput(undefined, "stderr");

      expect(rbModAncestors(klass)).toContain(Pundit.Authorization);
    });

    it("warns about deprecation", async () => {
      const klass = class {};
      await expect(() => include(klass, Pundit)).toOutput(
        /^'include Pundit' is deprecated/,
        "stderr",
      );
    });
  });

  describe("Pundit::NotAuthorizedError", () => {
    it("can be initialized with a string as message", () => {
      const error = new NotAuthorizedError("must be logged in");
      expect(error.message).toBe("must be logged in");
    });
  });
});
