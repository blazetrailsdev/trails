import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EnvironmentInquirer, NullLogger, trailsRoot } from "@blazetrails/activesupport";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails, _resetTrailsEnv } from "../lib/trails.js";
import { Application } from "../lib/application.js";
import { BacktraceCleaner } from "../lib/backtrace-cleaner.js";
import { VERSION } from "../lib/gem-version.js";

beforeEach(() => {
  Trails.application = null;
  Trails.cache = null;
  Trails.logger = null;
  _resetTrailsEnv();
  Trails.appClass = null;
});
afterEach(() => {
  Trails.application = null;
  Trails.cache = null;
  Trails.logger = null;
  _resetTrailsEnv();
  Trails.appClass = null;
});

describe("Trails", () => {
  it("Trails.version returns the trailties package version", () => {
    expect(Trails.version()).toBe(VERSION.STRING);
  });

  it("Trails.application returns null when no app is registered", () => {
    expect(Trails.application).toBeNull();
  });

  it("Trails.application returns the registered Application instance", () => {
    class MyApp extends Application {}
    Application.register(MyApp);
    expect(Trails.application).toBeInstanceOf(MyApp);
  });

  it("Trails.application memoizes the first non-null result (Rails: @application ||= ...)", () => {
    class MyApp extends Application {}
    Application.register(MyApp);
    const first = Trails.application;
    class OtherApp extends Application {}
    Application.register(OtherApp);
    expect(Trails.application).toBe(first);
    expect(Trails.application).toBeInstanceOf(MyApp);
  });

  it("Trails.application= overrides the appClass-derived instance", () => {
    class MyApp extends Application {}
    Application.register(MyApp);
    class OtherApp extends Application {}
    Application.register(OtherApp);
    const other = OtherApp.instance();
    Trails.application = other;
    expect(Trails.application).toBe(other);
  });

  it("Trails.configuration delegates to application.config", () => {
    class CApp extends Application {}
    Application.register(CApp);
    expect(Trails.configuration).toBe(CApp.instance().config);
  });

  it("Trails.env returns an EnvironmentInquirer wrapping TRAILS_ENV (NOT NODE_ENV)", () => {
    const trailsEnv = env.TRAILS_ENV;
    setEnv("TRAILS_ENV", "staging");
    try {
      _resetTrailsEnv();
      expect(Trails.env).toBeInstanceOf(EnvironmentInquirer);
      expect(Trails.env.toString()).toBe("staging");
    } finally {
      setEnv("TRAILS_ENV", trailsEnv);
      _resetTrailsEnv();
    }
  });

  it("Trails.env falls back to NODE_ENV when TRAILS_ENV is unset", () => {
    const rackEnv = env.RACK_ENV;
    const trailsEnv = env.TRAILS_ENV;
    setEnv("TRAILS_ENV", undefined);
    setEnv("RACK_ENV", "production");
    try {
      _resetTrailsEnv();
      expect(Trails.env.toString()).toBe("production");
    } finally {
      setEnv("RACK_ENV", rackEnv);
      setEnv("TRAILS_ENV", trailsEnv);
      _resetTrailsEnv();
    }
  });

  it("Trails.env= accepts a string and wraps it in EnvironmentInquirer", () => {
    Trails.env = "test";
    expect((Trails.env as any).isTest()).toBe(true);
    expect(Trails.env.toString()).toBe("test");
  });

  it("Trails.backtraceCleaner returns a memoized BacktraceCleaner", () => {
    expect(Trails.backtraceCleaner).toBeInstanceOf(BacktraceCleaner);
    expect(Trails.backtraceCleaner).toBe(Trails.backtraceCleaner);
  });

  it("Trails.logger is null by default and accepts assignment", () => {
    expect(Trails.logger).toBeNull();
    const logger = new NullLogger();
    Trails.logger = logger;
    expect(Trails.logger).toBe(logger);
  });

  it("Trails.groups includes :default, current env, and option-matched keys", () => {
    Trails.env = "development";
    expect(Trails.groups()).toEqual(["default", "development"]);
    expect(Trails.groups({ assets: ["development", "test"] })).toEqual([
      "default",
      "development",
      "assets",
    ]);
    expect(Trails.groups({ assets: ["production"] })).toEqual(["default", "development"]);
  });

  it("Trails.groups concatenates TRAILS_GROUPS env entries (Rails-faithful: no trim)", () => {
    Trails.env = "development";
    setEnv("TRAILS_GROUPS", "assets,workers");
    try {
      expect(Trails.groups()).toEqual(["default", "development", "assets", "workers"]);
    } finally {
      setEnv("TRAILS_GROUPS", undefined);
    }
  });

  it("Trails.groups TRAILS_GROUPS drops trailing empties but keeps middle ones (Ruby split semantics)", () => {
    Trails.env = "development";
    setEnv("TRAILS_GROUPS", "assets,,workers,,");
    try {
      expect(Trails.groups()).toEqual(["default", "development", "assets", "", "workers"]);
    } finally {
      setEnv("TRAILS_GROUPS", undefined);
    }
  });

  it("Trails.root resolves to undefined when no app is registered", () => {
    expect(Trails.root()).toBeUndefined();
  });

  it("Trails.root reflects a config.setRoot override, not the discovered source root", () => {
    class RootApp extends Application {}
    Application.register(RootApp);
    RootApp.findRoot = () => new Pathname("/discovered/source");
    const app = RootApp.instance();
    app.config.setRoot("/srv/override");
    expect(Trails.root()?.toString()).toBe("/srv/override");
  });

  it("Trails.root falls back to the discovered root when config.root is unset", () => {
    class DiscoveredApp extends Application {}
    Application.register(DiscoveredApp);
    DiscoveredApp.findRoot = () => new Pathname("/discovered/source");
    const app = DiscoveredApp.instance();
    expect(Trails.root()?.toString()).toBe("/discovered/source");
  });

  it("Trails.root agrees with the trailsRoot seam", async () => {
    class SeamApp extends Application {}
    Application.register(SeamApp);
    const discovered = await mkdtemp(join(tmpdir(), "trails-seam-"));
    SeamApp.findRoot = () => new Pathname(discovered);
    const app = SeamApp.instance();
    await Trails.initializeBang();
    app.config.setRoot("/srv/override");
    expect(Trails.root()?.toString()).toBe(trailsRoot());
    expect(trailsRoot()).toBe("/srv/override");
  });

  it("Trails.root synthesizes no cwd of its own — the fallback is Application#root's (Rails: find_root's Dir.pwd)", async () => {
    class NoRootApp extends Application {}
    Application.register(NoRootApp);
    expect(Trails.root()?.toString()).toBe(await File.realpathAsync(Dir.pwd()));
  });

  it("Trails.publicPath honors a config.setRoot override when discovery is unresolved", async () => {
    class OverriddenPubApp extends Application {}
    Application.register(OverriddenPubApp);
    const app = OverriddenPubApp.instance();
    app.config.setRoot("/srv/override");
    expect(String(Trails.publicPath())).toBe("/srv/override/public");
  });

  it("Trails.initialized() is false before initialize, true after", async () => {
    class InitApp extends Application {}
    Application.register(InitApp);
    expect(Trails.isInitialized()).toBe(false);
    await Trails.initializeBang();
    expect(Trails.isInitialized()).toBe(true);
  });

  it("Trails.initializeBang() throws when no application is registered", async () => {
    await expect(Trails.initializeBang()).rejects.toThrow(/Trails.application is not set/);
  });

  it("Trails.initialized() throws when no application is registered (Rails: no allow_nil:)", () => {
    expect(() => Trails.isInitialized()).toThrow(/Trails.application is not set/);
  });

  it("Trails.publicPath returns null when no application is registered", async () => {
    expect(Trails.publicPath()).toBeNull();
  });

  it('Trails.publicPath returns the first expanded entry of paths["public"]', async () => {
    class PubApp extends Application {}
    Application.register(PubApp);
    const app = PubApp.instance();
    const stubPath = { first: () => "/srv/app/public" };
    app.paths = () =>
      ({ get: (k: string) => (k === "public" ? stubPath : undefined) }) as unknown as ReturnType<
        typeof app.paths
      >;
    expect(String(Trails.publicPath())).toBe("/srv/app/public");
  });
});
