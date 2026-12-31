import { include } from "@blazetrails/ruby-compat/include";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it } from "vitest";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import { TestHelp } from "../../lib/test-help.js";

const Flipper = FlipperModule as typeof FlipperModule & {
  crossApp: NamedProxy;
  internal: NamedProxy;
};
const describedClass = TestHelp;

function newExampleClass(): new () => typeof TestHelp {
  class ExampleClass {}
  include(ExampleClass, TestHelp);
  return ExampleClass as new () => typeof TestHelp;
}

describe("Flipper::TestHelp", () => {
  it("does not remove features from an instance memoized before configure", async () => {
    const appAdapter = new Flipper.Adapters.Memory();
    Flipper.configure((config) => {
      config.adapter(() => appAdapter);
    });
    await Flipper.enable("checkout");

    describedClass.flipperConfigure();
    await describedClass.flipperReset();

    expect(await appAdapter.features()).toEqualRuby(new Set(["checkout"]));
  });

  it("uses a separate shared Memory adapter for each named instance", async () => {
    Flipper.configure((config) => {
      config.named("cross_app");
      config.named("internal");
    });

    describedClass.flipperConfigure();
    await Flipper.crossApp.enable("chat");

    expect(await new Thread(() => Flipper.crossApp.isEnabled("chat")).value()).toBe(true);
    expect(await Flipper.internal.isEnabled("chat")).toBe(false);
    expect(await Flipper.isEnabled("chat")).toBe(false);
  });

  it("shares Memory for a non-Cloud named instance added after test setup", async () => {
    describedClass.flipperConfigure();
    Flipper.configure((config) => config.named("cross_app"));

    await describedClass.flipperReset();
    await Flipper.crossApp.enable("chat");

    expect(await new Thread(() => Flipper.crossApp.isEnabled("chat")).value()).toBe(true);
  });

  it("clears named features while preserving registered groups", async () => {
    Flipper.configure((config) => config.named("cross_app"));
    Flipper.crossApp.register("beta", () => true);
    describedClass.flipperConfigure();
    await Flipper.crossApp.enable("chat");
    const retained = Flipper.crossApp.instance;

    await describedClass.flipperReset();

    expect(await retained.isEnabled("chat")).toBe(false);
    expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);
    expect(Flipper.crossApp.isGroupExists("beta")).toBe(true);
  });

  it("reuses named test adapters across examples while clearing features", async () => {
    Flipper.configure((config) => config.named("cross_app"));
    describedClass.flipperConfigure();
    const named = Flipper.configuration.namedConfiguration("cross_app")!;
    const version = named.version;
    const exampleClass = newExampleClass();

    await new exampleClass().flipperReset();
    await Flipper.enable("search");
    await Flipper.crossApp.enable("chat");
    const retained = Flipper.crossApp.instance;

    await new exampleClass().flipperReset();

    expect(named.version).toEqual(version);
    expect(await Flipper.isEnabled("search")).toBe(false);
    expect(await retained.isEnabled("chat")).toBe(false);
    expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);
    await retained.enable("shared");
    expect(await Flipper.crossApp.isEnabled("shared")).toBe(true);
  });

  it("clears named features enabled in another thread while this one memoizes", async () => {
    Flipper.configure((config) => config.named("cross_app"));
    describedClass.flipperConfigure();
    const exampleClass = newExampleClass();

    await new exampleClass().flipperReset();
    (Flipper.crossApp.adapter as InstanceType<typeof Flipper.Adapters.Memoizable>).memoize = true;
    await Flipper.crossApp.features();
    await new Thread(() => Flipper.crossApp.enable("chat")).join();

    await new exampleClass().flipperReset();

    expect(await Flipper.crossApp.isEnabled("chat")).toBe(false);
  });
});
