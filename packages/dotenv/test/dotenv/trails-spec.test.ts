import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Dependencies,
  Logger as ActiveSupportLogger,
  runLoadHooks,
} from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Application, Trails } from "@blazetrails/trailties";
import { fixturePath } from "../spec-helper.js";

import { Dotenv } from "../../lib/dotenv.js";
import { ReplayLogger } from "../../lib/replay-logger.js";
import "../../lib/trails.js";

describe("Dotenv::Trails", () => {
  let logOutput: StringIO;
  let _application: Application | undefined;
  const autorestore = vi.fn(() => ({}));

  const application = () =>
    (_application ??= (() => {
      const klass = class extends Application {};
      Application.register(klass, fixturePath().toString());
      const { config } = klass.instance();
      config.loadDefaults("8.1");
      config.eagerLoad = false;
      config.logger = new ActiveSupportLogger(logOutput);
      config.setRoot(fixturePath());
      return klass.instance();
    })());

  let autoloadPaths: typeof Dependencies.autoloadPaths;
  let autoloadOncePaths: typeof Dependencies.autoloadOncePaths;
  let savedPwd: string;

  beforeEach(() => {
    autoloadPaths = [...Dependencies.autoloadPaths];
    autoloadOncePaths = [...Dependencies.autoloadOncePaths];
    savedPwd = Dir.pwd();
    Dir.chdir(fixturePath().toString());

    logOutput = new StringIO();
    _application = undefined;
    vi.doMock("../../lib/autorestore.js", autorestore);

    Trails.env = "test";
    Trails.application = null;
    Trails.logger = null;
    delete (Dotenv.Trails as unknown as { _instance?: unknown })._instance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("../../lib/autorestore.js");
    autorestore.mockClear();
    delete TopLevel.Spring;
    delete TopLevel.ClimateControl;
    delete TopLevel.IceAge;
    Dir.chdir(savedPwd);
    Dependencies.autoloadPaths = autoloadPaths;
    Dependencies.autoloadOncePaths = autoloadOncePaths;
  });

  describe("files", () => {
    it("loads files for development environment", () => {
      Trails.env = "development";

      expect(Dotenv.Trails.files).toEqual([
        ".env.development.local",
        ".env.local",
        ".env.development",
        ".env",
      ]);
    });

    it("does not load .env.local in test trails environment", () => {
      Trails.env = "test";
      expect(Dotenv.Trails.files).toEqual([".env.test.local", ".env.test", ".env"]);
    });

    it("can be modified in place", () => {
      Dotenv.Trails.files.push(".env.shared");
      expect(Dotenv.Trails.files.at(-1)).toBe(".env.shared");
    });
  });

  it("watches other loaded files with Spring", async () => {
    const spring = stubSpring({ loadWatcher: true });
    await application().initializeBang();
    const path = fixturePath("plain.env");
    Dotenv.load(path);
    expect(spring.watcher).toContain(path.toString());
  });

  it("doesn't raise an error if Spring.watch is not defined", async () => {
    stubSpring({ loadWatcher: false });

    await expect(application().initializeBang()).resolves.not.toThrow();
  });

  describe("before_configuration", () => {
    it("calls #load", () => {
      const load = vi.spyOn(Dotenv.Trails.instance(), "load").mockReturnValue({});
      runLoadHooks("before_configuration", Object);
      expect(load).toHaveBeenCalledOnce();
    });
  });

  describe("load", () => {
    const subject = () => application().initializeBang();

    it("watches .env with Spring", async () => {
      const spring = stubSpring({ loadWatcher: true });
      await subject();
      expect(spring.watcher).toContain(fixturePath(".env").toString());
    });

    it("loads .env.test before .env", async () => {
      await subject();
      expect(ENV["DOTENV"]).toBe("test");
    });

    it("loads configured files", async () => {
      Dotenv.Trails.files = [fixturePath("plain.env")];
      await expect(subject).toChange(() => ENV["PLAIN"], { from: undefined, to: "true" });
    });

    it("loads file relative to Trails.root", async () => {
      vi.spyOn(Trails, "root").mockReturnValue(new Pathname("/tmp"));
      Dotenv.Trails.files = [".env"];
      const load = vi.spyOn(Dotenv, "load").mockReturnValue({});
      await subject();
      expect(load).toHaveBeenCalledExactlyOnceWith("/tmp/.env", { overwrite: false });
    });

    it("returns absolute paths unchanged", async () => {
      Dotenv.Trails.files = ["/tmp/.env"];
      const load = vi.spyOn(Dotenv, "load").mockReturnValue({});
      await subject();
      expect(load).toHaveBeenCalledExactlyOnceWith("/tmp/.env", { overwrite: false });
    });

    describe("with overwrite = true", () => {
      beforeEach(() => {
        Dotenv.Trails.overwrite = true;
      });

      it("overwrites .env with .env.test", async () => {
        await subject();
        expect(ENV["DOTENV"]).toBe("test");
      });

      it("overwrites any existing ENV variables", async () => {
        setEnv("DOTENV", "predefined");
        await expect(subject).toChange(() => ENV["DOTENV"], { from: "predefined", to: "test" });
      });
    });
  });

  describe("root", () => {
    it("returns Trails.root", () => {
      application();
      expect(Dotenv.Trails.root()).toEqual(Trails.root());
    });

    describe("when Trails.root is nil", () => {
      beforeEach(() => {
        vi.spyOn(Trails, "root").mockReturnValue(null);
      });

      it("falls back to TRAILS_ROOT", () => {
        setEnv("TRAILS_ROOT", "/tmp");
        expect(Dotenv.Trails.root().toString()).toBe("/tmp");
      });
    });
  });

  describe("autorestore", () => {
    it("is loaded if TRAILS_ENV=test", async () => {
      expect(Dotenv.Trails.autorestore).toBe(true);
      await application().initializeBang();
      expect(autorestore).toHaveBeenCalledOnce();
    });

    it("is not loaded if TRAILS_ENV=development", async () => {
      Trails.env = "development";
      expect(Dotenv.Trails.autorestore).toBe(false);
      await application().initializeBang();
      expect(autorestore).not.toHaveBeenCalled();
    });

    it("is not loaded if autorestore set to false", async () => {
      Dotenv.Trails.autorestore = false;
      await application().initializeBang();
      expect(autorestore).not.toHaveBeenCalled();
    });

    it("is not loaded if ClimateControl is defined", async () => {
      TopLevel.ClimateControl = {};
      await application().initializeBang();
      expect(autorestore).not.toHaveBeenCalled();
    });

    it("is not loaded if IceAge is defined", async () => {
      TopLevel.IceAge = {};
      await application().initializeBang();
      expect(autorestore).not.toHaveBeenCalled();
    });
  });

  describe("logger", () => {
    it("replays to Trails.logger", async () => {
      expect(Dotenv.Trails.logger).toBeInstanceOf(ReplayLogger);
      Dotenv.Trails.logger.debug("test");

      await application().initializeBang();

      expect(Dotenv.Trails.logger).not.toBeInstanceOf(ReplayLogger);
      expect(logOutput.string()).toContain("[dotenv] test");
    });

    it("does not replace custom logger", async () => {
      const logger = new Logger(logOutput);

      Dotenv.Trails.logger = logger;
      await application().initializeBang();
      expect(Dotenv.Trails.logger).toBe(logger);
    });
  });

  function stubSpring({ loadWatcher = true }: { loadWatcher?: boolean }) {
    const spring = {
      watcher: new Set<string>(),
      ...(loadWatcher ? { watch: (path: string) => spring.watcher.add(path) } : {}),
    } as { watcher: Set<string>; watch?(path: string): void };
    return (TopLevel.Spring = spring);
  }
});
