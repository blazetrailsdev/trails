import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Kredis } from "../lib/kredis.js";
import fixture from "./fixtures/config/redis/shared.js";
import "./test-helper.js";

describe("ConnectionsTest", () => {
  let originalGlobalNamespace: string | null | undefined;

  beforeEach(() => {
    Kredis.connections = {};
    originalGlobalNamespace = Kredis.globalNamespace;
    Kredis.globalNamespace = null;
  });

  afterEach(() => {
    Kredis.globalNamespace = originalGlobalNamespace;
    Kredis.namespace = null;
    vi.restoreAllMocks();
  });

  it("clear all", async () => {
    const list = await Kredis.list("mylist");
    await list.append("one");
    expect(await list.elements()).toEqual(["one"]);

    await Kredis.clearAll();
    expect(await list.elements()).toEqual([]);
  });

  it("clear all with namespace", async () => {
    await (await Kredis.configuredFor("shared")).set("mykey", "don't remove me");

    Kredis.namespace = "test-1";
    const integer = await Kredis.integer("myinteger");
    await integer.setValue(1);

    await Kredis.clearAll();

    expect(await integer.value()).toBeNull();
    expect(await (await Kredis.configuredFor("shared")).get("mykey")).toEqual("don't remove me");
  });

  it("config from file", async () => {
    const fixtureConfig = fixture.test;

    vi.spyOn(Kredis.configurator, "configFor").mockReturnValue(fixtureConfig);
    vi.spyOn(Kredis.configurator, "root").mockReturnValue(
      new Pathname(import.meta.dirname).join("fixtures"),
    );
    expect((await Kredis.redis()).inspect()).toMatch(/redis:\/\/127.0.0.1:6379\/4/);
  });

  it("default config in env", async () => {
    setEnv("REDIS_URL", "redis://127.0.0.1:6379/3");
    try {
      expect((await Kredis.redis()).inspect()).toMatch(/redis:\/\/127.0.0.1:6379\/3/);
    } finally {
      setEnv("REDIS_URL", null);
    }
  });

  it("default config without env", async () => {
    expect((await Kredis.redis()).inspect()).toMatch(/redis:\/\/127.0.0.1:6379/);
  });

  it("custom config is missing", async () => {
    await expect(async () => {
      await (await Kredis.configuredFor("missing")).set("mykey", "won't get set");
    }).rejects.toThrow();
  });
});
