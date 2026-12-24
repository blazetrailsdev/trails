import { describe, expect, it } from "vitest";
import { include } from "../lib/include.js";
import { NoMethodError } from "../lib/no-method-error.js";
import { Singleton } from "../lib/singleton.js";

describe("Singleton", () => {
  class Config {
    declare static instance: () => Config;
  }
  include(Config, Singleton);

  it("answers one instance per class", () => {
    expect(Config.instance()).toBeInstanceOf(Config);
    expect(Config.instance()).toBe(Config.instance());
  });

  it("keeps a subclass's instance apart from its parent's", () => {
    class Sub extends Config {}
    expect(Sub.instance()).toBeInstanceOf(Sub);
    expect(Sub.instance()).not.toBe(Config.instance());
  });

  it("raises NoMethodError from new", () => {
    expect(() => (Config as unknown as Record<"new", () => never>).new()).toThrow(NoMethodError);
    expect(() => (Config as unknown as Record<"new", () => never>).new()).toThrow(
      "private method `new' called for class Config",
    );
  });

  it("raises TypeError on clone and dup", () => {
    const instance = Config.instance() as Config & { clone(): never; dup(): never };
    expect(() => instance.clone()).toThrow("can't clone instance of singleton Config");
    expect(() => instance.dup()).toThrow("can't dup instance of singleton Config");
  });

  it("raises TypeError when included into a module", () => {
    expect(() => include({}, Singleton)).toThrow(TypeError);
  });
});
