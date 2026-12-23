import { Parameters } from "@blazetrails/actionpack";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  AuthorizationNotPerformedError,
  InvalidConstructorError,
  NotAuthorizedError,
  NotDefinedError,
  PolicyScopingNotPerformedError,
} from "../lib/pundit.js";
import { double } from "./spec-helper.js";
import { Controller } from "./support/lib/controller.js";
import { InstanceTracking } from "./support/lib/instance-tracking.js";
import {
  Article,
  ArticleTag,
  Comment,
  Customer,
  DummyCurrentUser,
  Post,
  Wiki,
} from "./support/models.js";
import { PostPolicy, PublicationPolicy, type DummyCurrentUserPolicy } from "./support/policies.js";

const toParams = (params: Record<string, unknown>): Parameters => new Parameters(params);

describe("Pundit::Authorization", () => {
  let controller: Controller;
  let user: unknown;
  let post: Post;
  let comment: Comment;
  let article: Article;
  let articleTag: ArticleTag;
  let wiki: Wiki;

  beforeEach(() => {
    user = double("user");
    controller = new Controller(user, "update", toParams({}));
    post = new Post(user);
    comment = new Comment();
    article = new Article();
    articleTag = new ArticleTag();
    wiki = new Wiki();
  });

  describe("#verify_authorized", () => {
    it("does nothing when authorized", async () => {
      await controller.authorize(post);
      controller.verifyAuthorized();
    });

    it("raises an exception when not authorized", () => {
      expect(() => controller.verifyAuthorized()).toThrow(AuthorizationNotPerformedError);
    });
  });

  describe("#verify_policy_scoped", () => {
    it("does nothing when policy_scope is used", () => {
      controller.policyScope(Post);
      controller.verifyPolicyScoped();
    });

    it("raises an exception when policy_scope is not used", () => {
      expect(() => controller.verifyPolicyScoped()).toThrow(PolicyScopingNotPerformedError);
    });
  });

  describe("#pundit_policy_authorized?", () => {
    it("is true when authorized", async () => {
      await controller.authorize(post);
      expect(controller.isPunditPolicyAuthorized()).toBe(true);
    });

    it("is false when not authorized", () => {
      expect(controller.isPunditPolicyAuthorized()).toBe(false);
    });
  });

  describe("#pundit_policy_scoped?", () => {
    it("is true when policy_scope is used", () => {
      controller.policyScope(Post);
      expect(controller.isPunditPolicyScoped()).toBe(true);
    });

    it("is false when policy scope is not used", () => {
      expect(controller.isPunditPolicyScoped()).toBe(false);
    });
  });

  describe("#authorize", () => {
    it("infers the policy name and authorizes based on it", async () => {
      expect(await controller.authorize(post)).toBeTruthy();
    });

    it("returns the record on successful authorization", async () => {
      expect(await controller.authorize(post)).toBe(post);
    });

    it("returns the record when passed record with namespace ", async () => {
      expect(await controller.authorize([":project", comment], "isUpdate")).toBe(comment);
    });

    it("returns the record when passed record with nested namespace ", async () => {
      expect(await controller.authorize([":project", ":admin", comment], "isUpdate")).toBe(comment);
    });

    it("returns the policy name symbol when passed record with headless policy", async () => {
      expect(await controller.authorize(":publication", "isCreate")).toBe(":publication");
    });

    it("returns the class when passed record not a particular instance", async () => {
      expect(await controller.authorize(Post, "isShow")).toBe(Post);
    });

    it("can be given a different permission to check", async () => {
      expect(await controller.authorize(post, "isShow")).toBeTruthy();
      await expect(controller.authorize(post, "isDestroy")).rejects.toThrow(NotAuthorizedError);
    });

    it("can be given a different policy class", async () => {
      expect(
        await controller.authorize(post, "isCreate", { policyClass: PublicationPolicy }),
      ).toBeTruthy();
    });

    it("works with anonymous class policies", async () => {
      expect(await controller.authorize(articleTag, "isShow")).toBeTruthy();
      await expect(controller.authorize(articleTag, "isDestroy")).rejects.toThrow(
        NotAuthorizedError,
      );
    });

    it("throws an exception when the permission check fails", async () => {
      await expect(controller.authorize(new Post())).rejects.toThrow(NotAuthorizedError);
    });

    it("throws an exception when a policy cannot be found", async () => {
      await expect(controller.authorize(Article)).rejects.toThrow(NotDefinedError);
    });

    it("caches the policy", async () => {
      expect(controller.policies().get(post)).toBeNil();
      await controller.authorize(post);
      expect(controller.policies().get(post)).not.toBeNil();
    });

    it("raises an error when the given record is nil", async () => {
      await expect(controller.authorize(null, "isDestroy")).rejects.toThrow(NotAuthorizedError);
    });

    it("raises an error with a invalid policy constructor", async () => {
      await expect(controller.authorize(wiki, "isDestroy")).rejects.toThrow(
        InvalidConstructorError,
      );
    });
  });

  describe("#skip_authorization", () => {
    it("disables authorization verification", () => {
      controller.skipAuthorization();
      expect(() => controller.verifyAuthorized()).not.toThrow();
    });
  });

  describe("#skip_policy_scope", () => {
    it("disables policy scope verification", () => {
      controller.skipPolicyScope();
      expect(() => controller.verifyPolicyScoped()).not.toThrow();
    });
  });

  describe("#pundit_user", () => {
    it("returns the same thing as current_user", () => {
      expect(controller.punditUser()).toBe(controller.currentUser);
    });
  });

  describe("#policy", () => {
    it("returns an instantiated policy", () => {
      const policy = controller.policy<PostPolicy>(post);
      expect(policy.user).toBe(user);
      expect(policy.post).toBe(post);
    });

    it("throws an exception if the given policy can't be found", () => {
      expect(() => controller.policy(article)).toThrow(NotDefinedError);
    });

    it("raises an error with a invalid policy constructor", () => {
      expect(() => controller.policy(wiki)).toThrow(InvalidConstructorError);
    });

    it("allows policy to be injected", () => {
      const newPolicy = double();
      controller.policies().set(post, newPolicy);

      expect(controller.policy(post)).toBe(newPolicy);
    });
  });

  describe("#policy_scope", () => {
    it("returns an instantiated policy scope", () => {
      expect(controller.policyScope(Post)).toBe(":published");
    });

    it("allows policy scope class to be overridden", () => {
      expect(controller.policyScope(Post, { policyScopeClass: PublicationPolicy.Scope })).toBe(
        ":published",
      );
    });

    it("throws an exception if the given policy can't be found", () => {
      expect(() => controller.policyScope(Article)).toThrow(NotDefinedError);
    });

    it("raises an error with a invalid policy scope constructor", () => {
      expect(() => controller.policyScope(Wiki)).toThrow(InvalidConstructorError);
    });

    it("allows policy_scope to be injected", () => {
      const newScope = double();
      controller.policyScopes().set(Post, newScope);

      expect(controller.policyScope(Post)).toBe(newScope);
    });
  });

  describe("#permitted_attributes", () => {
    it("checks policy for permitted attributes", async () => {
      const params = toParams({ post: { title: "Hello", votes: 5, admin: true } });

      const action = "update";

      expect((await new Controller(user, action, params).permittedAttributes(post)).toH()).toEqual(
        new HashWithIndifferentAccess({
          title: "Hello",
          votes: 5,
        }),
      );
      expect(
        (await new Controller(double(), action, params).permittedAttributes(post)).toH(),
      ).toEqual(new HashWithIndifferentAccess({ votes: 5 }));
    });

    it("checks policy for permitted attributes for record of a ActiveModel type", async () => {
      const customerPost = new Customer.Post(user);
      const params = toParams({ customer_post: { title: "Hello", votes: 5, admin: true } });

      const action = "update";

      expect(
        (await new Controller(user, action, params).permittedAttributes(customerPost)).toH(),
      ).toEqual(new HashWithIndifferentAccess({ title: "Hello", votes: 5 }));
      expect(
        (await new Controller(double(), action, params).permittedAttributes(customerPost)).toH(),
      ).toEqual(new HashWithIndifferentAccess({ votes: 5 }));
    });

    it("goes through the policy cache", async () => {
      const params = toParams({ post: { title: "Hello" } });
      const user = double();
      const post = new Post(user);
      const controller = new Controller(user, "update", params);

      const instances = InstanceTracking.instances(PostPolicy);
      expect(await controller.permittedAttributes(post)).toBeTruthy();
      expect(await controller.permittedAttributes(post)).toBeTruthy();
      expect(InstanceTracking.instances(PostPolicy) - instances).toBe(1);
    });
  });

  describe("#permitted_attributes_for_action", () => {
    it("is checked if it is defined in the policy", async () => {
      const params = toParams({ post: { title: "Hello", body: "blah", votes: 5, admin: true } });

      const action = "revise";
      expect((await new Controller(user, action, params).permittedAttributes(post)).toH()).toEqual(
        new HashWithIndifferentAccess({
          body: "blah",
        }),
      );
    });

    it("can be explicitly set", async () => {
      const params = toParams({ post: { title: "Hello", body: "blah", votes: 5, admin: true } });

      const action = "update";
      expect(
        (await new Controller(user, action, params).permittedAttributes(post, "revise")).toH(),
      ).toEqual(new HashWithIndifferentAccess({ body: "blah" }));
    });
  });

  describe("#pundit_reset!", () => {
    it("allows authorize to react to a user change", async () => {
      expect(await controller.authorize(post)).toBeTruthy();

      controller.currentUser = double();
      controller.punditResetBang();
      await expect(controller.authorize(post)).rejects.toThrow(NotAuthorizedError);
    });

    it("allows policy to react to a user change", () => {
      expect(controller.policy<DummyCurrentUserPolicy>(DummyCurrentUser).user).toBe(user);

      const newUser = double("new user");
      controller.currentUser = newUser;
      controller.punditResetBang();
      expect(controller.policy<DummyCurrentUserPolicy>(DummyCurrentUser).user).toBe(newUser);
    });

    it("allows policy scope to react to a user change", () => {
      expect(controller.policyScope(DummyCurrentUser)).toBe(user);

      const newUser = double("new user");
      controller.currentUser = newUser;
      controller.punditResetBang();
      expect(controller.policyScope(DummyCurrentUser)).toBe(newUser);
    });

    it("resets the pundit context", () => {
      expect(controller.pundit().user).toBe(user);

      const newUser = double();
      controller.currentUser = newUser;
      expect(controller.pundit().user).toBe(user);
      controller.punditResetBang();
      expect(controller.pundit().user).toBe(newUser);
    });

    it("clears pundit_policy_authorized? flag", () => {
      expect(controller.isPunditPolicyAuthorized()).toBe(false);

      controller.skipAuthorization();
      expect(controller.isPunditPolicyAuthorized()).toBe(true);

      controller.punditResetBang();
      expect(controller.isPunditPolicyAuthorized()).toBe(false);
    });

    it("clears pundit_policy_scoped? flag", () => {
      expect(controller.isPunditPolicyScoped()).toBe(false);

      controller.skipPolicyScope();
      expect(controller.isPunditPolicyScoped()).toBe(true);

      controller.punditResetBang();
      expect(controller.isPunditPolicyScoped()).toBe(false);
    });
  });
});
