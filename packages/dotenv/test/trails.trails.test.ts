import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { rbFSend, rbModName } from "@blazetrails/ruby-compat/object";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { Rake } from "@blazetrails/rake";
import { Application, Trails } from "@blazetrails/trailties";
import { captureOutput, fixturePath } from "./spec-helper.js";

import { Dotenv } from "../lib/dotenv.js";
import { ReplayLogger } from "../lib/replay-logger.js";
import "../lib/trails.js";

describe("Dotenv::Trails outside its spec", () => {
  let savedPwd: string;

  beforeEach(() => {
    savedPwd = Dir.pwd();
    Dir.chdir(fixturePath().toString());
    Trails.env = "test";
    delete (Dotenv.Trails as unknown as { _instance?: unknown })._instance;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Rake.application!.topLevelTasks = [];
    Rake.application!.options.showTasks = null;
    Dir.chdir(savedPwd);
  });

  it("has loaded the files by the time register returns", () => {
    class App extends Application {}
    expect(ENV["DOTENV"]).toBeUndefined();
    Application.register(App, fixturePath().toString());
    expect(ENV["DOTENV"]).toBe("test");
  });

  it("names itself by its path", () => {
    expect(rbModName(Dotenv.Trails)).toBe("Dotenv::Trails");
    expect(Dotenv.Trails.railtieName()).toBe("dotenv_trails");
    expect(rbModName(ReplayLogger)).toBe("Dotenv::ReplayLogger");
  });

  it("reads the environment from the rake tasks being run", () => {
    const envFor = (tasks: string[], showTasks: string | null = null) => {
      delete (Dotenv.Trails as unknown as { _instance?: unknown })._instance;
      Rake.application!.topLevelTasks = tasks;
      Rake.application!.options.showTasks = showTasks;
      return String(Dotenv.Trails.env);
    };
    Trails.env = "production";
    expect(envFor(["test:models"])).toBe("test");
    expect(envFor(["default"])).toBe("test");
    expect(envFor(["spec"], "tasks")).toBe("development");
    expect(envFor(["db:migrate", "testing"])).toBe("production");
  });

  it("warns and overwrites on overload", () => {
    const load = vi.spyOn(Dotenv, "load").mockReturnValue({});
    const warn = vi.spyOn(Dotenv.Trails.deprecator(), "warn").mockReturnValue(undefined);
    Dotenv.Trails.files = ["/tmp/.env"];
    Dotenv.Trails.overload();
    expect(warn).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledExactlyOnceWith("/tmp/.env", { overwrite: true });
  });

  it("replays severity, progname and block, once", () => {
    const { logger } = Dotenv.Trails;
    const block = () => "message";
    logger.info("prog", block);
    const add = vi.fn(() => true);
    Dotenv.Trails.logger = { add } as unknown as Logger;
    expect(add).toHaveBeenCalledExactlyOnceWith(Logger.INFO, null, "prog", block);
    (logger as unknown as { replay(logger: Logger): void }).replay({ add } as unknown as Logger);
    expect(add).toHaveBeenCalledOnce();
  });

  it("deprecates Dotenv.Trailtie in favour of Dotenv.Trails", () => {
    const deprecator = (Dotenv.Trailtie as unknown as { _deprecator: { warn(): unknown } })
      ._deprecator;
    const warn = vi.spyOn(deprecator, "warn").mockReturnValue(undefined);
    expect(Dotenv.Trailtie.instance()).toBe(Dotenv.Trails.instance());
    expect(warn).toHaveBeenCalledWith(
      "Dotenv::Trailtie is deprecated! Use Dotenv::Trails instead.",
      expect.anything(),
    );
  });

  it("saves on a TestCase's setup and restores on its teardown", () => {
    class SavedTest extends TestCase {}
    const testCase = new SavedTest("test");
    onTestFinished(() => {
      setEnv("DOTENV", undefined);
      Dotenv.save();
    });
    setEnv("DOTENV", "before");
    rbFSend(testCase, "runCallbacks", "setup");
    setEnv("DOTENV", "during");
    rbFSend(testCase, "runCallbacks", "teardown");
    expect(ENV["DOTENV"]).toBe("before");
  });

  it("warns instead of raising when teardown cannot restore", () => {
    class ParallelTest extends TestCase {}
    const testCase = new ParallelTest("test");
    vi.spyOn(Dotenv, "restore").mockImplementation(() => {
      throw new ThreadError("not thread safe");
    });
    const output = captureOutput(() => rbFSend(testCase, "runCallbacks", "teardown"));
    expect(output).toBe(
      "not thread safe\nSet `config.dotenv.autorestore = false` in `config/initializers/test.ts`\n",
    );
  });
});
