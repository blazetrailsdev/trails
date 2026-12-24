import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PolicyFinder, Pundit } from "../lib/pundit.js";
import { double } from "./spec-helper.js";
import {
  Article,
  CommentFourFiveSix,
  CommentsRelation,
  Customer,
  Foo,
  Post,
} from "./support/models.js";
import { CommentPolicy, NilClassPolicy, PostPolicy, Project } from "./support/policies.js";

describe("Pundit::PolicyFinder", () => {
  let user: unknown;
  let post: Post;
  let comment: CommentFourFiveSix;
  let article: Article;

  beforeEach(() => {
    user = double();
    post = new Post(user);
    comment = new CommentFourFiveSix();
    article = new Article();
  });

  describe("SUFFIX", () => {
    it('expect(described_class::SUFFIX).to eq "Policy"', () => {
      expect(PolicyFinder.SUFFIX).toBe("Policy");
    });

    it("expect(Pundit::SUFFIX).to eq(described_class::SUFFIX)", () => {
      expect(Pundit.SUFFIX).toBe(PolicyFinder.SUFFIX);
    });
  });

  describe("#scope", () => {
    let subject: PolicyFinder;

    beforeEach(() => {
      subject = new PolicyFinder(post);
    });

    it("returns a policy scope", () => {
      expect(subject.scope()).toBe(PostPolicy.Scope);
    });

    describe("policy is nil", () => {
      it("returns nil", () => {
        vi.spyOn(subject, "policy").mockReturnValue(null);
        expect(subject.scope()).toEqualRuby(null);
      });
    });
  });

  describe("#policy", () => {
    describe("with an instance", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(post);

        expect(object.policy()).toBe(PostPolicy);
      });
    });

    describe("with an array of symbols", () => {
      it("returns the associated namespaced policy", () => {
        const object = new PolicyFinder([":project", ":post"]);

        expect(object.policy()).toBe(Project.PostPolicy);
      });
    });

    describe("with an array of a symbol and an instance", () => {
      it("returns the associated namespaced policy", () => {
        const object = new PolicyFinder([":project", post]);

        expect(object.policy()).toBe(Project.PostPolicy);
      });
    });

    describe("with an array of a symbol and a class with a specified policy class", () => {
      it("returns the associated namespaced policy", () => {
        const object = new PolicyFinder([":project", Customer.Post]);

        expect(object.policy()).toBe(Project.PostPolicy);
      });
    });

    describe("with an array of a symbol and a class with a specified model name", () => {
      it("returns the associated namespaced policy", () => {
        const object = new PolicyFinder([":project", CommentsRelation]);

        expect(object.policy()).toBe(Project.CommentPolicy);
      });
    });

    describe("with a class", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(Post);

        expect(object.policy()).toBe(PostPolicy);
      });
    });

    describe("with a class which has a specified policy class", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(Customer.Post);

        expect(object.policy()).toBe(PostPolicy);
      });
    });

    describe("with an instance which has a specified policy class", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(new Customer.Post(user));

        expect(object.policy()).toBe(PostPolicy);
      });
    });

    describe("with a class which has a specified model name", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(CommentsRelation);

        expect(object.policy()).toBe(CommentPolicy);
      });
    });

    describe("with an instance which has a specified policy class", () => {
      it("returns the associated policy", () => {
        const object = new PolicyFinder(new CommentsRelation());

        expect(object.policy()).toBe(CommentPolicy);
      });
    });

    describe("with nil", () => {
      it("returns a NilClassPolicy", () => {
        const object = new PolicyFinder(null);

        expect(object.policy()).toBe(NilClassPolicy);
      });
    });

    describe("with a class that doesn't have an associated policy", () => {
      it("returns nil", () => {
        const object = new PolicyFinder(Foo);

        expect(object.policy()).toEqualRuby(null);
      });
    });
  });

  describe("#scope!", () => {
    describe("@object is nil", () => {
      it("returns the NilClass policy's scope class", () => {
        const subject = new PolicyFinder(null);
        expect(subject.scopeBang()).toBe(NilClassPolicy.Scope);
      });
    });

    describe("@object is defined", () => {
      it("returns the scope", () => {
        const subject = new PolicyFinder(post);
        expect(subject.scopeBang()).toBe(PostPolicy.Scope);
      });
    });
  });

  describe("#param_key", () => {
    describe("object responds to model_name", () => {
      it("returns the param_key", () => {
        const subject = new PolicyFinder(comment);
        expect(subject.object).toRespondTo("modelName");
        expect(subject.paramKey()).toBe("comment_four_five_six");
      });
    });

    describe("object is a class", () => {
      it("returns the param_key", () => {
        const subject = new PolicyFinder(Article);
        expect(subject.object).not.toRespondTo("modelName");
        expect(subject.object).toBeInstanceOf(Function);
        expect(subject.paramKey()).toBe("article");
      });
    });

    describe("object is an instance of a class", () => {
      it("returns the param_key", () => {
        const subject = new PolicyFinder(article);
        expect(subject.object).not.toRespondTo("modelName");
        expect(subject.object).not.toBeInstanceOf(Function);
        expect(subject.object).toBeExactInstanceOf(Article);

        expect(subject.paramKey()).toBe("article");
      });
    });

    describe("object is an array", () => {
      it("returns the param_key for the last element of the array", () => {
        const subject = new PolicyFinder([":project", article]);
        expect(subject.object).not.toRespondTo("modelName");
        expect(subject.object).not.toBeInstanceOf(Function);
        expect(subject.object).toBeExactInstanceOf(Array);

        expect(subject.paramKey()).toBe("article");
      });
    });
  });
});
