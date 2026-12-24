import { Parameters } from "@blazetrails/actionpack";
import { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { afterEach, describe, expect, it } from "vitest";
import {
  InvalidConstructorError,
  NotAuthorizedError,
  NotDefinedError,
  Pundit,
  type PolicyClass,
} from "../lib/pundit.js";
import { double } from "./spec-helper.js";
import { Controller } from "./support/lib/controller.js";
import { Post } from "./support/models.js";
import { PostPolicy } from "./support/policies.js";

const user = double("user");
const post = new Post(user);

const answering = (answer: unknown): PolicyClass =>
  class {
    constructor(_user: unknown, _record: unknown) {}
    isShow(): unknown {
      return answer;
    }
  };

const authorize = (policyClass: PolicyClass): Promise<unknown> =>
  Pundit.authorize(user, post, "isShow", { policyClass });

describe("Pundit (trails-only)", () => {
  it("names its constants as Ruby does", () => {
    expect(rbModName(Pundit)).toBe("Pundit");
    expect(rbModName(NotAuthorizedError)).toBe("Pundit::NotAuthorizedError");
    expect(rbModName(PostPolicy.Scope)).toBe("PostPolicy::Scope");
  });

  describe("a predicate's answer", () => {
    it("refuses only null, undefined and false, whether or not it is a promise", async () => {
      for (const refused of [null, undefined, false]) {
        await expect(authorize(answering(refused))).rejects.toThrow(NotAuthorizedError);
        await expect(authorize(answering(Promise.resolve(refused)))).rejects.toThrow(
          NotAuthorizedError,
        );
      }
      for (const permitted of [true, 0, "", [], "yes"]) {
        expect(await authorize(answering(permitted))).toBe(post);
        expect(await authorize(answering(Promise.resolve(permitted)))).toBe(post);
      }
    });

    it("raises what a predicate raises", async () => {
      const failure = new RangeError("no database");
      class Failing {
        constructor(_user: unknown, _record: unknown) {}
        async isShow(): Promise<boolean> {
          throw failure;
        }
      }
      await expect(authorize(Failing)).rejects.toBe(failure);
    });

    it("raises rather than permits when the policy has no such predicate", async () => {
      await expect(
        Pundit.authorize(user, post, "isShwo", { policyClass: PostPolicy }),
      ).rejects.toThrow(/isShwo/);
    });
  });

  describe("a record that is a relation", () => {
    it("is authorized without its query running, and still chains", async () => {
      let ran = 0;
      const relation = {
        then(resolve: (rows: unknown[]) => void) {
          ran++;
          resolve([]);
        },
        where: () => "chained",
      };
      const answer = await Pundit.authorize(user, relation, "isShow", {
        policyClass: answering(true),
      });
      expect(ran).toBe(0);
      expect(answer.where()).toBe("chained");
    });
  });

  describe("a policy's constructor", () => {
    afterEach(() => {
      delete (TopLevel as Record<string, unknown>).PostPolicy;
      constSet(TopLevel, "PostPolicy", PostPolicy);
    });

    const seat = (klass: PolicyClass): void => {
      delete (TopLevel as Record<string, unknown>).PostPolicy;
      constSet(TopLevel, "PostPolicy", klass);
    };

    it("is refused unless it requires one or two arguments", () => {
      seat(class {});
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
      seat(
        class {
          constructor(_user: unknown, _record: unknown, _extra: unknown) {}
        } as unknown as PolicyClass,
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
    });

    it("lets an error of its own win when it requires no argument", () => {
      seat(
        class {
          constructor() {
            throw new RangeError("its own");
          }
        },
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(new RangeError("its own"));
    });

    it("has an ArgumentError it raises converted", () => {
      seat(
        class {
          constructor(_user: unknown, _record: unknown) {
            throw new ArgumentError("bad record");
          }
        },
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
    });

    it("may require only the user", () => {
      class UserPolicy {
        constructor(_user: unknown) {}
      }
      seat(UserPolicy);
      expect(Pundit.policyBang(user, post)).toBeInstanceOf(UserPolicy);
    });

    it("is refused when it takes only optional or rest parameters", () => {
      seat(
        class {
          constructor(_user: unknown = null, _record: unknown = null) {}
        },
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
      seat(
        class {
          constructor(..._args: unknown[]) {}
        },
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
    });

    it("is refused for a third parameter marked optional, and not for one with a default", () => {
      seat(
        class {
          constructor(_user: unknown, _record: unknown, _options?: object) {}
        },
      );
      expect(() => Pundit.policyBang(user, post)).toThrow(InvalidConstructorError);
      class DefaultedPolicy {
        constructor(_user: unknown, _record: unknown, _options: object = {}) {}
      }
      seat(DefaultedPolicy);
      expect(Pundit.policyBang(user, post)).toBeInstanceOf(DefaultedPolicy);
    });

    it("may be inherited", () => {
      class Child extends PostPolicy {}
      seat(Child);
      expect(Pundit.policyBang(user, post)).toBeInstanceOf(Child);
    });

    it("refuses a promise as the user or the record", async () => {
      await expect(Pundit.authorize(Promise.resolve(user), post, "isShow")).rejects.toThrow(
        TypeError,
      );
      await expect(
        Pundit.authorize(user, Promise.resolve(post), "isShow", { policyClass: PostPolicy }),
      ).rejects.toThrow(/await the record first/);
    });
  });

  it("finds no scope for a policy class that has no name", () => {
    const record = { policyClass: (() => class {})() };
    expect(Pundit.policyScope(user, record)).toBeNull();
    expect(() => Pundit.policyScopeBang(user, record)).toThrow(NotDefinedError);
  });

  it("splats the permitted attributes as Ruby does", async () => {
    const permitted = async (answer: unknown): Promise<unknown> => {
      class AnsweringPolicy {
        constructor(_user: unknown, _record: unknown) {}
        permittedAttributes(): unknown {
          return answer;
        }
      }
      const params = new Parameters({ post: { title: "Hello", votes: 5, t: "x" } });
      const controller = new Controller(user, "update", params);
      controller.policies().set(post, new AnsweringPolicy(user, post));
      return (await controller.permittedAttributes(post)).toH();
    };
    const hash = (attributes: object) => new HashWithIndifferentAccess({ ...attributes });
    expect(await permitted(["title", "votes"])).toEqual(hash({ title: "Hello", votes: 5 }));
    expect(await permitted("title")).toEqual(hash({ title: "Hello" }));
    expect(await permitted(null)).toEqual(hash({}));
    expect(await permitted(undefined)).toEqual(hash({}));
  });

  it("types an unawaited predicate as an error in a condition", () => {
    const typed = (policy: Controller["policy"]): void => {
      // @ts-expect-error TS2801
      if (policy(post).isEdit()) void 0; // eslint-disable-line @typescript-eslint/no-misused-promises
      // @ts-expect-error TS2339
      void policy(post).user;
      void policy<PostPolicy>(post).user;
    };
    expect(typed).toBeTypeOf("function");
  });
});
