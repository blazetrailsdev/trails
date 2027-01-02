import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import "../spec-helper.js";

const Flipper = FlipperModule as typeof FlipperModule & { crossApp: NamedProxy };

describe("a named instance's name", () => {
  it("is camelCase on Flipper and keeps its spelling elsewhere", () => {
    const named = Flipper.configuration.named("cross_app");

    expect(Flipper.crossApp).toBe(Flipper.named("cross_app"));
    expect(Flipper.named(":cross_app")).toBe(Flipper.crossApp);
    expect((Flipper as unknown as Record<string, unknown>)["cross_app"]).toBeUndefined();
    expect(named.envKey).toBe("flipper_cross_app");
    expect(Flipper.crossApp.inspect()).toBe("#<Flipper::NamedProxy name=:cross_app>");
  });

  it.each(["name", "then", "constructor", "length", "call", "is_enabled", "to_string"])(
    "rejects %s, whose camelCase spelling Flipper answers",
    (name) => {
      expect(() => Flipper.configuration.named(name)).toThrow(Flipper.InvalidNamedInstanceName);
    },
  );

  it("accepts a name Flipper has only as a constant", () => {
    expect(Flipper.configuration.named("adapters").name).toBe("adapters");
  });
});

describe("NamedProxy", () => {
  it("forwards to the DSL, its readers and its memoize writer included", async () => {
    Flipper.configuration.named("cross_app");
    const { crossApp } = Flipper;

    expect(crossApp.adapter).toBe(crossApp.instance.adapter);
    expect(crossApp.isMemoizing()).toBe(false);
    crossApp.memoize = true;
    expect(crossApp.instance.isMemoizing()).toBe(true);
    expect(rbObjRespondTo(crossApp, "isEnabled")).toBe(true);
    expect(rbObjRespondTo(crossApp, "call")).toBe(false);
    expect(rbObjRespondTo(crossApp, "nope")).toBe(false);
    expect(() => crossApp.methodMissing("nope")).toThrow(/undefined method 'nope'/);
    expect(await Promise.resolve(crossApp)).toBe(crossApp);
  });

  it("raises for a Cloud instance until flipper/cloud is imported", () => {
    Flipper.configuration.named("cross_app").cloud({ token: "token" });
    expect(() => Flipper.crossApp.instance).toThrow("cannot load such file -- flipper/cloud");
  });
});
