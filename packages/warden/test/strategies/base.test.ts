import type {} from "@blazetrails/vitest-matchers";
import { beforeEach, describe, expect, it } from "vitest";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { Warden } from "../../lib/index.js";
import { Strategies } from "../../lib/strategies.js";
import { Base } from "../../lib/strategies/base.js";
import { envWithParams } from "../helpers/request-helper.js";

const RAS = Strategies;

describe("Warden::Strategies::Base", () => {
  beforeEach(() => {
    Strategies.clearBang();
  });

  describe("headers", () => {
    it("should have headers", async () => {
      Strategies.add("foo", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.headers({ foo: "bar" });
        });
      });
      const strategy = new (Strategies.get("foo")!)(envWithParams());
      await strategy._runBang();
      expect(strategy.headers()["foo"]).toBe("bar");
    });

    it("should allow us to clear the headers", async () => {
      Strategies.add("foo", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.headers({ foo: "bar" });
        });
      });
      const strategy = new (Strategies.get("foo")!)(envWithParams());
      await strategy._runBang();
      expect(strategy.headers()["foo"]).toBe("bar");
      hashClear(strategy.headers());
      expect(strategy.headers()).toBeEmpty();
    });
  });

  it("should have a user object", async () => {
    RAS.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        this.successBang("foo");
      });
    });
    const strategy = new (RAS.get("foobar")!)(envWithParams());
    await strategy._runBang();
    expect(strategy.user).toBe("foo");
  });

  it("should be performed after run", async () => {
    RAS.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {});
    });
    const strategy = new (RAS.get("foobar")!)(envWithParams());
    expect(strategy.isPerformed()).toBeFalsy();
    await strategy._runBang();
    expect(strategy.isPerformed()).toBeTruthy();
    strategy.clearBang();
    expect(strategy.isPerformed()).toBeFalsy();
  });

  it("should set the scope when initialized with one", () => {
    RAS.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {});
    });
    const strategy = new (RAS.get("foobar")!)(envWithParams(), "user");
    expect(strategy.scope).toBe("user");
  });

  it("should allow you to set a message", async () => {
    RAS.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        this.message = "foo message";
      });
    });
    const strategy = new (RAS.get("foobar")!)(envWithParams());
    await strategy._runBang();
    expect(strategy.message).toBe("foo message");
  });

  it("should provide access to the errors", async () => {
    RAS.add("foobar", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        this.errors().add("foo", "foo has an error");
      });
    });
    const env = envWithParams();
    env["warden"] = new Warden.Proxy!(env, new Warden.Manager!({}));
    const strategy = new (RAS.get("foobar")!)(env);
    await strategy._runBang();
    expect(strategy.errors().on("foo")).toEqual(["foo has an error"]);
  });

  describe("halting", () => {
    it("should allow you to halt a strategy", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.haltBang();
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.isHalted()).toBeTruthy();
    });

    it("should not be halted if halt was not called", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          return "foo";
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.isHalted()).toBeFalsy();
    });
  });

  describe("pass", () => {
    it("should allow you to pass", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.pass();
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.isHalted()).toBeFalsy();
      expect(str.user).toBeNull();
    });
  });

  describe("redirect", () => {
    it("should allow you to set a redirection", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.redirectBang("/foo/bar");
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.user).toBeNull();
    });

    it("should mark the strategy as halted when redirecting", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.redirectBang("/foo/bar");
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.isHalted()).toBeTruthy();
    });

    it("should escape redirected url parameters", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.redirectBang("/foo/bar", { foo: "bar" });
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.headers()["Location"]).toBe("/foo/bar?foo=bar");
    });

    it("should allow you to set a message", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.redirectBang(
            "/foo/bar",
            { foo: "bar" },
            { message: "You are being redirected foo" },
          );
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.headers()["Location"]).toBe("/foo/bar?foo=bar");
      expect(str.message).toBe("You are being redirected foo");
    });

    it("should set the action as :redirect", async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.redirectBang("/foo/bar", { foo: "bar" }, { message: "foo" });
        });
      });
      const str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
      expect(str.result).toBe("redirect");
    });
  });

  describe("failure", () => {
    let hard: Base;
    let soft: Base;

    beforeEach(() => {
      RAS.add("hardFail", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.failBang("You are not cool enough");
        });
      });
      RAS.add("softFail", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.fail("You are too soft");
        });
      });
      hard = new (RAS.get("hardFail")!)(envWithParams());
      soft = new (RAS.get("softFail")!)(envWithParams());
    });

    it("should allow you to fail hard", async () => {
      await hard._runBang();
      expect(hard.user).toBeNull();
    });

    it("should halt the strategies when failing hard", async () => {
      await hard._runBang();
      expect(hard.isHalted()).toBeTruthy();
    });

    it("should allow you to set a message when failing hard", async () => {
      await hard._runBang();
      expect(hard.message).toBe("You are not cool enough");
    });

    it("should set the action as :failure when failing hard", async () => {
      await hard._runBang();
      expect(hard.result).toBe("failure");
    });

    it("should allow you to fail soft", async () => {
      await soft._runBang();
      expect(soft.user).toBeNull();
    });

    it("should not halt the strategies when failing soft", async () => {
      await soft._runBang();
      expect(soft.isHalted()).toBeFalsy();
    });

    it("should allow you to set a message when failing soft", async () => {
      await soft._runBang();
      expect(soft.message).toBe("You are too soft");
    });

    it("should set the action as :failure when failing soft", async () => {
      await soft._runBang();
      expect(soft.result).toBe("failure");
    });
  });

  describe("success", () => {
    let str: Base;

    beforeEach(() => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.successBang("Foo User", "Welcome to the club!");
        });
      });
      str = new (RAS.get("foobar")!)(envWithParams());
    });

    it("should allow you to succeed", async () => {
      await str._runBang();
    });

    it("should be authenticated after success", async () => {
      await str._runBang();
      expect(str.user).not.toBeNull();
    });

    it("should allow you to set a message when succeeding", async () => {
      await str._runBang();
      expect(str.message).toBe("Welcome to the club!");
    });

    it("should store the user", async () => {
      await str._runBang();
      expect(str.user).toBe("Foo User");
    });

    it("should set the action as :success", async () => {
      await str._runBang();
      expect(str.result).toBe("success");
    });
  });

  describe("custom response", () => {
    let str: Base;

    beforeEach(async () => {
      RAS.add("foobar", null, function () {
        rbModDefineMethod(this, "authenticateBang", function (this: Base) {
          this.customBang([521, { foo: "bar" }, ["BAD"]]);
        });
      });
      str = new (RAS.get("foobar")!)(envWithParams());
      await str._runBang();
    });

    it("should allow me to set a custom rack response", () => {
      expect(str.user).toBeNull();
    });

    it("should halt the strategy", () => {
      expect(str.isHalted()).toBeTruthy();
    });

    it("should provide access to the custom rack response", () => {
      expect(str.customResponse).toEqual([521, { foo: "bar" }, ["BAD"]]);
    });

    it("should set the action as :custom", async () => {
      await str._runBang();
      expect(str.result).toBe("custom");
    });
  });
});
