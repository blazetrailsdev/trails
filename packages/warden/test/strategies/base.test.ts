import { beforeEach, describe, expect, it } from "vitest";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Strategies } from "../../lib/strategies.js";
import { Base } from "../../lib/strategies/base.js";
import { envWithParams } from "../helpers/request-helper.js";

const RAS = Strategies;

function add(label: string, authenticateBang: (this: Base) => unknown): void {
  RAS.add(label, null, function () {
    rbModDefineMethod(this, "authenticateBang", authenticateBang);
  });
}

function build(label: string, env = envWithParams(), scope: string | null = null): Base {
  const klass = RAS.get(label) as unknown as typeof Base;
  return new klass(env, scope);
}

describe("Warden::Strategies::Base", () => {
  beforeEach(() => {
    Strategies.clearBang();
  });

  describe("headers", () => {
    it("should have headers", () => {
      add("foo", function () {
        this.headers({ foo: "bar" });
      });
      const strategy = build("foo");
      strategy._runBang();
      expect(strategy.headers()["foo"]).toBe("bar");
    });

    it("should allow us to clear the headers", () => {
      add("foo", function () {
        this.headers({ foo: "bar" });
      });
      const strategy = build("foo");
      strategy._runBang();
      expect(strategy.headers()["foo"]).toBe("bar");
      hashClear(strategy.headers());
      expect(strategy.headers()).toEqual({});
    });
  });

  it("should have a user object", () => {
    add("foobar", function () {
      this.successBang("foo");
    });
    const strategy = build("foobar");
    strategy._runBang();
    expect(strategy.user).toBe("foo");
  });

  it("should be performed after run", () => {
    add("foobar", function () {});
    const strategy = build("foobar");
    expect(strategy.isPerformed()).toBe(false);
    strategy._runBang();
    expect(strategy.isPerformed()).toBe(true);
    strategy.clearBang();
    expect(strategy.isPerformed()).toBe(false);
  });

  it("should set the scope when initialized with one", () => {
    add("foobar", function () {});
    const strategy = build("foobar", envWithParams(), "user");
    expect(strategy.scope).toBe("user");
  });

  it("should allow you to set a message", () => {
    add("foobar", function () {
      this.message = "foo message";
    });
    const strategy = build("foobar");
    strategy._runBang();
    expect(strategy.message).toBe("foo message");
  });

  it.skip("should provide access to the errors", () => {});

  describe("halting", () => {
    it("should allow you to halt a strategy", () => {
      add("foobar", function () {
        this.haltBang();
      });
      const str = build("foobar");
      str._runBang();
      expect(str.isHalted()).toBe(true);
    });

    it("should not be halted if halt was not called", () => {
      add("foobar", function () {
        return "foo";
      });
      const str = build("foobar");
      str._runBang();
      expect(str.isHalted()).toBe(false);
    });
  });

  describe("pass", () => {
    it("should allow you to pass", () => {
      add("foobar", function () {
        this.pass();
      });
      const str = build("foobar");
      str._runBang();
      expect(str.isHalted()).toBe(false);
      expect(str.user).toBeNull();
    });
  });

  describe("redirect", () => {
    it("should allow you to set a redirection", () => {
      add("foobar", function () {
        this.redirectBang("/foo/bar");
      });
      const str = build("foobar");
      str._runBang();
      expect(str.user).toBeNull();
    });

    it("should mark the strategy as halted when redirecting", () => {
      add("foobar", function () {
        this.redirectBang("/foo/bar");
      });
      const str = build("foobar");
      str._runBang();
      expect(str.isHalted()).toBe(true);
    });

    it("should escape redirected url parameters", () => {
      add("foobar", function () {
        this.redirectBang("/foo/bar", { foo: "bar" });
      });
      const str = build("foobar");
      str._runBang();
      expect(str.headers()["Location"]).toBe("/foo/bar?foo=bar");
    });

    it("should allow you to set a message", () => {
      add("foobar", function () {
        this.redirectBang("/foo/bar", { foo: "bar" }, { message: "You are being redirected foo" });
      });
      const str = build("foobar");
      str._runBang();
      expect(str.headers()["Location"]).toBe("/foo/bar?foo=bar");
      expect(str.message).toBe("You are being redirected foo");
    });

    it("should set the action as :redirect", () => {
      add("foobar", function () {
        this.redirectBang("/foo/bar", { foo: "bar" }, { message: "foo" });
      });
      const str = build("foobar");
      str._runBang();
      expect(str.result).toBe("redirect");
    });
  });

  describe("failure", () => {
    let hard: Base;
    let soft: Base;

    beforeEach(() => {
      add("hardFail", function () {
        this.failBang("You are not cool enough");
      });
      add("softFail", function () {
        this.fail("You are too soft");
      });
      hard = build("hardFail");
      soft = build("softFail");
    });

    it("should allow you to fail hard", () => {
      hard._runBang();
      expect(hard.user).toBeNull();
    });

    it("should halt the strategies when failing hard", () => {
      hard._runBang();
      expect(hard.isHalted()).toBe(true);
    });

    it("should allow you to set a message when failing hard", () => {
      hard._runBang();
      expect(hard.message).toBe("You are not cool enough");
    });

    it("should set the action as :failure when failing hard", () => {
      hard._runBang();
      expect(hard.result).toBe("failure");
    });

    it("should allow you to fail soft", () => {
      soft._runBang();
      expect(soft.user).toBeNull();
    });

    it("should not halt the strategies when failing soft", () => {
      soft._runBang();
      expect(soft.isHalted()).toBe(false);
    });

    it("should allow you to set a message when failing soft", () => {
      soft._runBang();
      expect(soft.message).toBe("You are too soft");
    });

    it("should set the action as :failure when failing soft", () => {
      soft._runBang();
      expect(soft.result).toBe("failure");
    });
  });

  describe("success", () => {
    let str: Base;

    beforeEach(() => {
      add("foobar", function () {
        this.successBang("Foo User", "Welcome to the club!");
      });
      str = build("foobar");
    });

    it("should allow you to succeed", () => {
      str._runBang();
    });

    it("should be authenticated after success", () => {
      str._runBang();
      expect(str.user).not.toBeNull();
    });

    it("should allow you to set a message when succeeding", () => {
      str._runBang();
      expect(str.message).toBe("Welcome to the club!");
    });

    it("should store the user", () => {
      str._runBang();
      expect(str.user).toBe("Foo User");
    });

    it("should set the action as :success", () => {
      str._runBang();
      expect(str.result).toBe("success");
    });
  });

  describe("custom response", () => {
    let str: Base;

    beforeEach(() => {
      add("foobar", function () {
        this.customBang([521, { foo: "bar" }, ["BAD"]]);
      });
      str = build("foobar");
      str._runBang();
    });

    it("should allow me to set a custom rack response", () => {
      expect(str.user).toBeNull();
    });

    it("should halt the strategy", () => {
      expect(str.isHalted()).toBe(true);
    });

    it("should provide access to the custom rack response", () => {
      expect(str.customResponse).toEqual([521, { foo: "bar" }, ["BAD"]]);
    });

    it("should set the action as :custom", () => {
      str._runBang();
      expect(str.result).toBe("custom");
    });
  });
});
