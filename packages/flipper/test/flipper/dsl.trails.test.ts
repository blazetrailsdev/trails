import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it } from "vitest";
import type { DSL as FlipperDSL, InstanceOwner } from "../../lib/dsl.js";
import { Flipper } from "../../lib/flipper.js";
import { buildFlipper, buildMemoryAdapter } from "../support/spec-helpers.js";

const { Memoizable, Memory, Strict } = Flipper.Adapters;

const user = new Flipper.Actor("User;1");

describe("Flipper", () => {
  it("checks a flag on the default Memory adapter", async () => {
    expect(await Flipper.isEnabled("search", user)).toBe(false);
    await Flipper.enable("search", user);
    expect(await Flipper.isEnabled("search", user)).toBe(true);
    expect(await Flipper.isEnabled("search")).toBe(false);
    expect(await Flipper.features()).toEqual(new Set([Flipper.get("search")]));
    expect(await Flipper.preloadAll()).toEqual([Flipper.feature("search")]);
  });

  it("resolves a feature named in an expression", async () => {
    await Flipper.enableExpression("beta", Flipper.featureEnabled("search"));
    expect(await Flipper.isEnabled("beta")).toBe(false);
    await Flipper.enable("search");
    expect(await Flipper.isEnabled("beta")).toBe(true);
    await Flipper.enableExpression("old", Flipper.featureDisabled("search"));
    expect(await Flipper.isEnabled("old")).toBe(false);
  });

  it("gives each Thread its own instance, and a new configuration resets it", () => {
    const { instance } = Flipper;
    expect(Flipper.instance).toBe(instance);
    const threaded = new Thread(() => Flipper.instance).value();
    expect(threaded).toBeInstanceOf(Flipper.DSL);
    expect(threaded).not.toBe(instance);
    Flipper.configuration = new Flipper.Configuration();
    expect(Flipper.instance).not.toBe(instance);
  });

  it("yields the configuration to configure", () => {
    const memory = new Memory();
    Flipper.configure((config) => {
      config.adapter(() => memory);
      config.use(Strict, "raise");
    });
    expect(Flipper.adapterStack()).toBe("memoizable -> strict -> memory");
    expect((Flipper.adapter.adapter as InstanceType<typeof Strict>).handler).toBe("raise");
    expect(Flipper.configure()).toBeNull();
  });
});

describe("DSL", () => {
  it("wraps the adapter in Memoizable unless memoize is false", () => {
    const memory = buildMemoryAdapter();
    expect(Flipper.new(memory).adapter).toBeInstanceOf(Memoizable);
    const plain = Flipper.new(memory, { memoize: false });
    expect(plain.adapter).toBe(memory);
    expect(() => (plain.memoize = true)).toThrow(
      new NoMethodError("undefined method 'memoize=' for an instance of Flipper::Adapters::Memory"),
    );
    const dsl = buildFlipper(memory);
    dsl.memoize = true;
    expect(dsl.isMemoizing()).toBe(true);
  });

  it("memoizes a feature by name, and rejects a name that is not a String", () => {
    const dsl = buildFlipper();
    expect(dsl.get("search")).toBe(dsl.feature("search"));
    expect(dsl.feature(":search")).not.toBe(dsl.feature("search"));
    expect(() => dsl.feature(1 as never)).toThrow(
      new ArgumentError("1 must be a String or Symbol"),
    );
  });

  it("belongs to one instance, and resolves groups and features through it", async () => {
    const registry = new Flipper.Registry<InstanceType<typeof Flipper.Types.Group>>();
    const group = new Flipper.Types.Group("staff", () => true);
    registry.add("staff", group);
    const owner = {
      name: "cross_app",
      group: (name: string) => registry.get(name),
    } as InstanceOwner;
    const dsl = buildFlipper();
    const before = dsl.feature("search");
    expect(dsl.claimInstanceOwner(owner).claimInstanceOwner(owner)).toBe(dsl);
    const feature = dsl.feature("search");
    expect(feature).not.toBe(before);
    expect([feature.instanceKey, feature.featureResolver]).toEqual(["cross_app", dsl]);
    await dsl.enableGroup("search", "staff");
    expect(await dsl.isEnabled("search", user)).toBe(true);
    expect(() => (Flipper.instance = dsl)).toThrow(
      new Flipper.InvalidConfigurationValue(
        "A Flipper DSL cannot be shared by multiple Flipper instances",
      ),
    );
    const delegator = new SimpleDelegator(new SimpleDelegator(dsl)) as unknown as FlipperDSL;
    expect(() => (Flipper.instance = delegator)).toThrow(Flipper.InvalidConfigurationValue);
  });
});

describe("AdapterBuilder", () => {
  it("wraps the store in the order the adapters were added", () => {
    const store = buildMemoryAdapter();
    const builder = new Flipper.AdapterBuilder(function () {
      this.use(Strict, "warn");
      this.use(Memoizable);
      this.store(() => store);
    });
    expect(builder.toAdapter().adapterStack()).toBe("strict -> memoizable -> memory");
    expect(builder.buildStore()).toBe(store);
    builder.store({ call: () => store });
    expect(builder.buildStore()).toBe(store);
    const handler = () => null;
    builder.use(Strict, null, handler);
    const { adapter } = builder.toAdapter().adapter!;
    expect((adapter as InstanceType<typeof Strict>).handler).toBe(handler);
    builder.store(Memory, { search: { boolean: true } });
    expect(builder.buildStore()).toBeInstanceOf(Memory);
    expect(builder.buildStore()).not.toBe(store);
  });
});
