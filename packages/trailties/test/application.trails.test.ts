import { describe, expect, it, onTestFinished, vi } from "vitest";
import { useInMemoryDatabaseUrl } from "./support/in-memory-database-url.js";
import { Trailtie as BaseTrailtie } from "../lib/trailtie.js";
import { Trailtie as ActiveRecordTrailtie } from "../lib/trailties/active-record.js";
import { Logger, OrderedOptions } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { MockRequest } from "@blazetrails/rack";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    trailsTestOnlyNamespace: OrderedOptions & { customSerializers: string[] };
  }
}

describe("Application framework railtie initializers", () => {
  useInMemoryDatabaseUrl();

  it("runs a framework railtie initializer with the application as its argument", async () => {
    const seen: unknown[] = [];
    class RecordAppTrailtie extends BaseTrailtie {}
    BaseTrailtie.register(RecordAppTrailtie);
    RecordAppTrailtie.initializer("framework.record_app", (app: unknown) => {
      seen.push(app);
    });

    class RailtieBridgeApp extends Application {}
    Application.register(RailtieBridgeApp);
    const app = RailtieBridgeApp.instance();
    await app.initializeBang();

    expect(seen).toEqual([app]);
  });

  it("types an initializer's app and a framework config namespace without a cast", async () => {
    const seen: unknown[] = [];
    class RecordConfigTrailtie extends BaseTrailtie {
      static {
        this.config.trailsTestOnlyNamespace = Object.assign(new OrderedOptions(), {
          customSerializers: [],
        });
        this.config.trailsTestOnlyNamespace.customSerializers = ["a"];
      }
    }
    BaseTrailtie.register(RecordConfigTrailtie);
    RecordConfigTrailtie.initializer("framework.record_config", (app) => {
      seen.push(app.root, app.config.trailsTestOnlyNamespace.customSerializers);
    });

    class ConfigBridgeApp extends Application {}
    Application.register(ConfigBridgeApp);
    const app = ConfigBridgeApp.instance();
    await app.initializeBang();

    expect(seen).toEqual([app.root, ["a"]]);
  });

  it("runs the app's own initializers first when railtiesOrder is [:all, :main_app]", async () => {
    const ran: string[] = [];
    class RecordOrderTrailtie extends BaseTrailtie {}
    BaseTrailtie.register(RecordOrderTrailtie);
    RecordOrderTrailtie.initializer("framework.record_order", () => {
      ran.push("framework");
    });

    class OrderedBridgeApp extends Application {
      static {
        this.initializer("app.record_order", () => {
          ran.push("app");
        });
      }
    }
    Application.register(OrderedBridgeApp);
    const app = OrderedBridgeApp.instance();
    app.config.railtiesOrder = [":all", ":main_app"];
    await app.initializeBang();

    expect(ran).toEqual(["app", "framework"]);
  });

  it("runs the ActiveRecord railtie initializers on boot", async () => {
    expect(BaseTrailtie.subclasses()).toContain(ActiveRecordTrailtie);

    class ActiveRecordBootApp extends Application {}
    Application.register(ActiveRecordBootApp);
    const app = ActiveRecordBootApp.instance();
    await app.initializeBang();

    expect(app.deprecators.get("activeRecord")).toBeDefined();
  });

  it("two applications do not share deprecators", async () => {
    class FirstDeprecatorApp extends Application {}
    Application.register(FirstDeprecatorApp);
    const first = FirstDeprecatorApp.instance();
    await first.initializeBang();

    class SecondDeprecatorApp extends Application {}
    Application.register(SecondDeprecatorApp);
    const second = SecondDeprecatorApp.instance();

    expect(first.deprecators.get("activeRecord")).toBeDefined();
    expect(second.deprecators.get("activeRecord")).toBeUndefined();
  });

  it("calls config.loadDefaults from the generated application's static block without a cast", () => {
    class GeneratedApplication extends Application {
      static {
        this.config.loadDefaults("8.0");
      }
    }

    expect(GeneratedApplication.config.loadedConfigVersion).toBe("8.0");
  });
});

function makeBasicApp<T extends typeof Application>(klass: T): InstanceType<T> {
  const app = new klass() as InstanceType<T>;
  app.config.secretKeyBase = "b3c631c314c0bbca50c1b2843150fe33";
  return app;
}

describe("Application#env_config", () => {
  it("maps config.action_dispatch.debug_exception_log_level to its Logger constant (application.rb:325)", () => {
    class LogLevelApp extends Application {}
    const app = makeBasicApp(LogLevelApp);
    app.config.actionDispatch.debugExceptionLogLevel = ":error";

    expect(app.envConfig()["action_dispatch.debug_exception_log_level"]).toBe(Logger.ERROR);
  });

  it("raises NameError for a level Logger has no constant for, as const_get does", () => {
    class BadLogLevelApp extends Application {}
    const app = makeBasicApp(BadLogLevelApp);
    const saved = app.config.actionDispatch.debugExceptionLogLevel;
    (app.config.actionDispatch as { debugExceptionLogLevel: string }).debugExceptionLogLevel =
      ":loud";

    try {
      expect(() => app.envConfig()).toThrow(
        new NameError("uninitialized constant ActiveSupport::Logger::LOUD", "LOUD"),
      );
    } finally {
      app.config.actionDispatch.debugExceptionLogLevel = saved;
    }
  });

  it("seeds a request env with the action_dispatch cookie keys a signed jar reads, and the content_security_policy keys (application.rb:333-346)", () => {
    class CookieApp extends Application {}
    const app = makeBasicApp(CookieApp);
    const policy = app.config.contentSecurityPolicy((p) => p.defaultSrc(":self"));
    const env = MockRequest.envFor("/");

    const request = app.buildRequest(env);

    expect(env["action_dispatch.key_generator"]).toBe(app.keyGenerator());
    expect(env["action_dispatch.content_security_policy"]).toBe(policy);
    const jar = request.cookieJar();
    jar.signed.set("user_id", "42");
    expect(jar.signed.get("user_id")).toBe("42");
  });
});

describe("Application#requireEnvironmentBang", () => {
  function tmpRoot(): string {
    const root = File.join(Dir.tmpdir(), `trails-require-environment-${SecureRandom.hex(8)}`);
    FileUtils.mkdirP(File.join(root, "config"));
    return root;
  }

  it("imports config/environment.ts when the application has one", async () => {
    const root = tmpRoot();
    const flag = `__trailsRequireEnvironment${SecureRandom.hex(4)}`;
    File.write(File.join(root, "config/environment.ts"), `globalThis.${flag} = true;\n`);
    try {
      class EnvironmentApp extends Application {}
      Application.register(EnvironmentApp);
      const app = EnvironmentApp.instance();
      app.config.setRoot(root);

      await app.requireEnvironmentBang();

      expect((globalThis as Record<string, unknown>)[flag]).toBe(true);
    } finally {
      FileUtils.rmRf(root);
    }
  });

  it("requires nothing when config/environment.ts does not exist", async () => {
    const root = tmpRoot();
    try {
      class NoEnvironmentApp extends Application {}
      Application.register(NoEnvironmentApp);
      const app = NoEnvironmentApp.instance();
      app.config.setRoot(root);

      await expect(app.requireEnvironmentBang()).resolves.toBeUndefined();
      expect(app.isInitialized()).toBe(false);
    } finally {
      FileUtils.rmRf(root);
    }
  });
});

describe("Application#configFor", () => {
  it("names the file at the root where no config directory exists", async () => {
    const root = Dir.mktmpdir("no_config_dir");
    onTestFinished(() => void FileUtils.rmRf(root));
    File.write(`${root}/config.ts`, "");
    class NoConfigDirApp extends Application {}
    Application.register(NoConfigDirApp, root);
    await expect(NoConfigDirApp.instance().configFor("custom")).rejects.toThrow(
      /^Could not load configuration\. No such file - \/custom\.ts$/,
    );
  });

  it("names a missing Pathname as it was given", async () => {
    class MissingConfigApp extends Application {}
    Application.register(MissingConfigApp);
    await expect(
      MissingConfigApp.instance().configFor(new Pathname("/nowhere/custom.ts")),
    ).rejects.toThrow(/^Could not load configuration\. No such file - \/nowhere\/custom\.ts$/);
  });
});

describe("Application server blocks", () => {
  it("server registers the block on the application class", () => {
    class ServerApp extends Application {}
    Application.register(ServerApp);
    const blk = () => {};
    ServerApp.instance().server(blk);
    expect(ServerApp.registeredBlocksFor("server")).toEqual([blk]);
  });

  it("run_server_blocks runs every railtie's blocks, then the application's", async () => {
    class ServerOrderApp extends Application {}
    Application.register(ServerOrderApp);
    const app = ServerOrderApp.instance();
    const ran: string[] = [];
    const railtie = {
      async runServerBlocks(given: unknown) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        ran.push(given === app ? "railtie" : "wrong app");
      },
    };
    vi.spyOn(app, "railties").mockReturnValue([railtie] as never);
    app.server(() => {
      ran.push("application");
    });
    await app.loadServer();
    expect(ran).toEqual(["railtie", "application"]);
  });
});

describe("Application generators, runner and console blocks", () => {
  for (const kind of ["generators", "runner", "console"] as const) {
    it(`run_${kind}_blocks runs every railtie's blocks, then the application's`, async () => {
      class BlocksApp extends Application {}
      Application.register(BlocksApp);
      const app = BlocksApp.instance();
      const ran: string[] = [];
      const runner =
        kind === "generators"
          ? "runGeneratorsBlocks"
          : kind === "runner"
            ? "runRunnerBlocks"
            : "runConsoleBlocks";
      vi.spyOn(app, "railties").mockReturnValue([
        { [runner]: (given: unknown) => ran.push(given === app ? "railtie" : "wrong app") },
      ] as never);
      app[kind](() => {
        ran.push("application");
      });
      expect(BlocksApp.registeredBlocksFor(kind)).toHaveLength(1);
      await app[runner](app);
      expect(ran).toEqual(["railtie", "application"]);
    });
  }
});

describe("Application#messageVerifiers", () => {
  it("derives a rotation from its secretKeyBase keyword", () => {
    class RotationApp extends Application {}
    const app = new RotationApp();
    app.config.secretKeyBase = "new";
    const old = new (class extends Application {})();
    old.config.secretKeyBase = "old";
    const token = old.messageVerifiers().get("salt").generate("message");
    app.messageVerifiers().rotate({ secretKeyBase: "old" });
    expect(app.messageVerifier("salt").verified(token)).toBe("message");
  });
});

describe("Application configuration from the class body", () => {
  it("config.autoloadLib and autoloadLibOnce run from the application's static block", () => {
    const root = File.realpath(Dir.mktmpdir("autoload-lib-static-block"));
    Trails.application = null;
    try {
      class AutoloadLibStaticBlockApp extends Application {
        static {
          Application.register(this, root);
          this.config.setRoot(root);
          this.config.autoloadLib({ ignore: ["assets", "tasks"] });
          this.config.autoloadLibOnce({ ignore: "generators" });
        }
      }
      const app = AutoloadLibStaticBlockApp.instance();
      const lib = File.join(root, "lib");

      expect(app.config.autoloadPaths).toContain(lib);
      expect(app.config.autoloadOncePaths).toContain(lib);
      expect([...app.autoloaders.main.ignoredGlobPatterns]).toEqual([
        File.join(lib, "assets"),
        File.join(lib, "tasks"),
      ]);
      expect([...app.autoloaders.once.ignoredGlobPatterns]).toEqual([File.join(lib, "generators")]);
    } finally {
      Trails.application = null;
      FileUtils.rmRf(root);
    }
  });
});
