import { beforeEach, describe, expect, it } from "vitest";
import { Config } from "../lib/config.js";

describe("Warden::Config", () => {
  let config: Config;

  beforeEach(() => {
    config = new Config();
  });

  it("should behave like a hash", () => {
    config.set("foo", "bar");
    expect(config.get("foo")).toBe("bar");
  });

  it("should provide hash accessors", () => {
    config.failureApp = "foo";
    expect(config.get("failureApp")).toBe("foo");
    config.set("failureApp", "bar");
    expect(config.failureApp).toBe("bar");
  });

  it("should allow to read and set default strategies", () => {
    config.defaultStrategies("foo", "bar");
    expect(config.defaultStrategies()).toEqual(["foo", "bar"]);
  });

  it("should allow to silence missing strategies", () => {
    config.silenceMissingStrategiesBang();
    expect(config.isSilenceMissingStrategies()).toBe(true);
  });

  it("should set the default_scope", () => {
    expect(config.defaultScope).toBe("default");
    config.defaultScope = "foo";
    expect(config.defaultScope).toBe("foo");
  });

  it("should merge given options on initialization", () => {
    expect(new Config({ foo: "bar" }).get("foo")).toBe("bar");
  });

  it("should setup defaults with the scope_defaults method", () => {
    const c = new Config();
    c.scopeDefaults("foo", { strategies: ["foo", "bar"], store: false });
    expect(c.defaultStrategies({ scope: "foo" })).toEqual(["foo", "bar"]);
    expect(c.scopeDefaults("foo")).toEqual({ store: false });
  });
});
