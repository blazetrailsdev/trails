import "./trails-helper.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { DependencyError, EmberCli } from "@blazetrails/ember-cli-trails";
import { Helpers } from "@blazetrails/ember-cli-trails/helpers";
import { PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Trails } from "@blazetrails/trailties";
import { raised } from "./support/raised.js";

type PathSetOptions = ConstructorParameters<typeof PathSet>[0];
type TestApp = PathSetOptions["app"];

describe("EmberCli::PathSet", () => {
  describe("#root", () => {
    it("depends on the app name", () => {
      const app = buildApp({ name: "foo" });

      const pathSet = buildPathSet({ app });

      expect(pathSet.root()).toEqual(trailsRoot().join("foo"));
    });

    it("can be overridden", () => {
      const app = buildApp({ name: "foo", options: { path: "not-foo" } });

      const pathSet = buildPathSet({ app });

      expect(pathSet.root()).toEqual(trailsRoot().join("not-foo"));
    });
  });

  describe("#tmp", () => {
    it("is a child of #root", () => {
      const app = buildApp();

      const pathSet = buildPathSet({ app });

      expect(pathSet.tmp().isExist()).toBeTruthy();
      expect(pathSet.tmp()).toEqual(trailsRoot().join(app.name, "tmp"));
    });
  });

  describe("#log", () => {
    it("depends on the environment", () => {
      const app = buildApp({ name: "foo" });
      const pathSet = buildPathSet({ app, environment: "bar" });

      expect(pathSet.log()).toEqual(trailsRoot().join("log", "ember-foo.bar.log"));
      expect(trailsRoot().join("log").isExist()).toBeTruthy();
    });
  });

  describe("#dist", () => {
    it("depends on the app name", () => {
      const app = buildApp({ name: "foo" });

      const pathSet = buildPathSet({ app });

      expect(pathSet.dist().isExist()).toBeTruthy();
      expect(pathSet.dist()).toEqual(emberCliRoot().join("apps", "foo"));
    });
  });

  describe("#gemfile", () => {
    it("is a child of #root", () => {
      const app = buildApp({ name: "foo" });

      const pathSet = buildPathSet({ app });

      expect(pathSet.gemfile()).toEqual(trailsRoot().join("foo", "Gemfile"));
    });
  });

  describe("#lockfile", () => {
    it("is a child of #tmp", () => {
      const pathSet = buildPathSet();

      expect(pathSet.lockfile()).toEqual(pathSet.tmp().join("build.lock"));
    });
  });

  describe("#build_error_file", () => {
    it("is a child of #tmp", () => {
      const pathSet = buildPathSet();

      expect(pathSet.buildErrorFile()).toEqual(pathSet.tmp().join("error.txt"));
    });
  });

  describe("#ember", () => {
    it("is an executable child of #node_modules", () => {
      const app = buildApp();
      const pathSet = buildPathSet({ app });
      const emberPath = trailsRoot().join(app.name, "node_modules", "ember-cli", "bin", "ember");
      createExecutable(emberPath);

      const ember = pathSet.ember();

      expect([ember, ember.isExecutable()]).toEqual([emberPath, true]);
    });

    it("raises a DependencyError if the file isn't executable", () => {
      const pathSet = buildPathSet();

      expect(() => pathSet.ember()).toThrow(DependencyError);
    });
  });

  describe("#bower", () => {
    it("can be overridden", () => {
      const fakeBower = createExecutable(emberCliRoot().join("bower"));
      const app = buildApp({ options: { bowerPath: fakeBower.toString() } });
      const pathSet = buildPathSet({ app });

      const bower = pathSet.bower();

      expect([bower, bower!.isExecutable()]).toEqual([fakeBower, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakeBower = createExecutable(emberCliRoot().join("bower"));
      stubWhich({ bower: fakeBower.toString() });
      const pathSet = buildPathSet();

      const bower = pathSet.bower();

      expect([bower, bower!.isExecutable()]).toEqual([fakeBower, true]);
    });

    describe("when it is missing from the $PATH", () => {
      describe("bower.json exists", () => {
        it("raises a helpful exception", () => {
          const app = buildApp();
          createFile(appRootFor(app).join("bower.json"));
          stubWhich({ bower: null });
          const pathSet = buildPathSet();

          expect(() => pathSet.bower()).toThrow(raised(DependencyError, /bower is required/i));
        });

        describe("bower.json is missing", () => {
          it("returns nil", () => {
            stubWhich({ bower: null });
            const pathSet = buildPathSet();

            const bower = pathSet.bower();

            expect(bower).toBeNull();
          });
        });
      });
    });
  });

  describe("#bower_json", () => {
    it("is a child of #root", () => {
      const app = buildApp();
      const pathSet = buildPathSet({ app });

      const bowerJson = pathSet.bowerJson();

      expect(bowerJson).toEqual(appRootFor(app).join("bower.json"));
    });
  });

  describe("#vite?", () => {
    it("is false when the app has no Vite config", () => {
      const pathSet = buildPathSet();

      expect(pathSet.isVite()).toBeFalsy();
    });

    for (const configFile of PathSet.VITE_CONFIG_FILES) {
      it(`is true when the app has a ${configFile}`, () => {
        const app = buildApp();
        createFile(appRootFor(app).join(configFile));
        const pathSet = buildPathSet({ app });

        expect(pathSet.isVite()).toBeTruthy();
      });
    }
  });

  describe("#bower_components", () => {
    it("is a child of #root", () => {
      const app = buildApp({ name: "foo" });

      const pathSet = buildPathSet({ app });

      expect(pathSet.bowerComponents()).toEqual(trailsRoot().join("foo", "bower_components"));
    });
  });

  describe("#npm", () => {
    it("can be overridden", () => {
      const fakeNpm = createExecutable(emberCliRoot().join("npm"));
      const app = buildApp({ options: { npmPath: fakeNpm.toString() } });
      const pathSet = buildPathSet({ app });

      const npm = pathSet.npm();

      expect([npm, npm!.isExecutable()]).toEqual([fakeNpm, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakeNpm = createExecutable(emberCliRoot().join("npm"));
      stubWhich({ npm: fakeNpm.toString() });
      const pathSet = buildPathSet();

      const npm = pathSet.npm();

      expect([npm, npm!.isExecutable()]).toEqual([fakeNpm, true]);
    });
  });

  describe("#package_manager", () => {
    it("is npm by default", () => {
      const pathSet = buildPathSet();

      expect(pathSet.packageManager()).toBe("npm");
    });

    it("is the package manager requested", () => {
      const app = buildApp({ options: { packageManager: "pnpm" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.packageManager()).toBe("pnpm");
    });

    it("accepts the requested package manager as a String", () => {
      const app = buildApp({ options: { packageManager: "pnpm" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.packageManager()).toBe("pnpm");
    });

    it("is yarn when the deprecated yarn shorthand is given, with a warning", async () => {
      const app = buildApp({ options: { yarn: true } });
      const pathSet = buildPathSet({ app });

      await expect(() => pathSet.packageManager()).toOutput(
        /`yarn` option.*deprecated.*packageManager: "yarn"/,
        "stderr",
      );
      expect(pathSet.packageManager()).toBe("yarn");
    });

    it("warns about the yarn shorthand once", () => {
      const app = buildApp({ options: { yarn: true } });
      const pathSet = buildPathSet({ app });

      const warn = vi.spyOn(EmberCli.deprecator(), "warn").mockReturnValue(undefined);

      for (let i = 0; i < 2; i++) pathSet.packageManager();

      expect(warn).toHaveBeenCalledOnce();
    });

    it("prefers the package manager requested over the yarn shorthand", async () => {
      const app = buildApp({ options: { packageManager: "pnpm", yarn: true } });
      const pathSet = buildPathSet({ app });

      await expect(() => pathSet.packageManager()).not.toOutput(/./, "stderr");
      expect(pathSet.packageManager()).toBe("pnpm");
    });

    it("is pnpm when only the pnpm executable is named", () => {
      const app = buildApp({ options: { pnpmPath: "/usr/bin/pnpm" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.packageManager()).toBe("pnpm");
    });

    it("rejects an unsupported package manager", () => {
      const app = buildApp({ options: { packageManager: "bun" as never } });
      const pathSet = buildPathSet({ app });

      expect(() => pathSet.packageManager()).toThrow(
        raised(ArgumentError, /Unsupported package manager "bun"/),
      );
    });
  });

  describe("#yarn?", () => {
    it("is true when yarn is requested", () => {
      const app = buildApp({ options: { packageManager: "yarn" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.isYarn()).toBeTruthy();
    });

    it("is true when only the yarn executable is named", () => {
      const app = buildApp({ options: { yarnPath: "/usr/bin/yarn" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.isYarn()).toBeTruthy();
    });

    it("is false when yarn is neither requested nor named", () => {
      const pathSet = buildPathSet();

      expect(pathSet.isYarn()).toBeFalsy();
    });
  });

  describe("#yarn", () => {
    it("can be overridden", () => {
      const fakeYarn = createExecutable(emberCliRoot().join("yarn"));
      const app = buildApp({ options: { yarnPath: fakeYarn.toString() } });
      const pathSet = buildPathSet({ app });

      const yarn = pathSet.yarn();

      expect([yarn, yarn!.isExecutable()]).toEqual([fakeYarn, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakeYarn = createExecutable(emberCliRoot().join("yarn"));
      stubWhich({ yarn: fakeYarn.toString() });
      const app = buildApp({ options: { packageManager: "yarn" } });
      const pathSet = buildPathSet({ app });
      createExecutable(fakeYarn);

      const yarn = pathSet.yarn();

      expect([yarn, yarn!.isExecutable()]).toEqual([fakeYarn, true]);
    });

    describe("when the executable isn't installed on the system", () => {
      describe("and yarn is requested", () => {
        it("raises a DependencyError", () => {
          stubWhich({ yarn: null });
          const app = buildApp({ options: { packageManager: "yarn" } });
          const pathSet = buildPathSet({ app });

          expect(() => pathSet.yarn()).toThrow(DependencyError);
        });
      });

      describe("and yarn is not requested", () => {
        it("returns nil", () => {
          stubWhich({ yarn: null });
          const pathSet = buildPathSet();

          const yarn = pathSet.yarn();

          expect(yarn).toBeNull();
        });
      });
    });
  });

  describe("#pnpm?", () => {
    it("is true when pnpm is requested", () => {
      const app = buildApp({ options: { packageManager: "pnpm" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.isPnpm()).toBeTruthy();
    });

    it("is true when only the pnpm executable is named", () => {
      const app = buildApp({ options: { pnpmPath: "/usr/bin/pnpm" } });
      const pathSet = buildPathSet({ app });

      expect(pathSet.isPnpm()).toBeTruthy();
    });

    it("is false when pnpm is neither requested nor named", () => {
      const pathSet = buildPathSet();

      expect(pathSet.isPnpm()).toBeFalsy();
    });
  });

  describe("#pnpm", () => {
    it("can be overridden", () => {
      const fakePnpm = createExecutable(emberCliRoot().join("pnpm"));
      const app = buildApp({ options: { pnpmPath: fakePnpm.toString() } });
      const pathSet = buildPathSet({ app });

      const pnpm = pathSet.pnpm();

      expect([pnpm, pnpm!.isExecutable()]).toEqual([fakePnpm, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakePnpm = createExecutable(emberCliRoot().join("pnpm"));
      stubWhich({ pnpm: fakePnpm.toString() });
      const app = buildApp({ options: { packageManager: "pnpm" } });
      const pathSet = buildPathSet({ app });

      const pnpm = pathSet.pnpm();

      expect([pnpm, pnpm!.isExecutable()]).toEqual([fakePnpm, true]);
    });

    describe("when the executable isn't installed on the system", () => {
      describe("and pnpm is requested", () => {
        it("raises a DependencyError pointing at pnpm's instructions", () => {
          stubWhich({ pnpm: null });
          const app = buildApp({ options: { packageManager: "pnpm" } });
          const pathSet = buildPathSet({ app });

          expect(() => pathSet.pnpm()).toThrow(raised(DependencyError, /https:\/\/pnpm.io\//));
        });
      });

      describe("and pnpm is not requested", () => {
        it("returns nil", () => {
          stubWhich({ pnpm: null });
          const pathSet = buildPathSet();

          const pnpm = pathSet.pnpm();

          expect(pnpm).toBeNull();
        });
      });
    });
  });

  describe("#node_modules", () => {
    it("is a child of #root", () => {
      const app = buildApp({ name: "foo" });

      const pathSet = buildPathSet({ app });

      expect(pathSet.nodeModules()).toEqual(trailsRoot().join("foo", "node_modules"));
    });
  });

  describe("#tee", () => {
    it("can be overridden", () => {
      const fakeTee = createExecutable(trailsRoot().join("tee"));
      const app = buildApp({ options: { teePath: fakeTee.toString() } });
      const pathSet = buildPathSet({ app });

      const tee = pathSet.tee();

      expect([tee, tee!.isExecutable()]).toEqual([fakeTee, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakeTee = createExecutable(trailsRoot().join("tee"));
      stubWhich({ tee: fakeTee.toString() });
      const pathSet = buildPathSet();

      const tee = pathSet.tee();

      expect([tee, tee!.isExecutable()]).toEqual([fakeTee, true]);
    });
  });

  describe("#bundler", () => {
    it("can be overridden", () => {
      const fakeBundler = createExecutable(trailsRoot().join("bundler"));
      const app = buildApp({ options: { bundlerPath: fakeBundler.toString() } });
      const pathSet = buildPathSet({ app });

      const bundler = pathSet.bundler();

      expect([bundler, bundler!.isExecutable()]).toEqual([fakeBundler, true]);
    });

    it("can be inferred from the $PATH", () => {
      const fakeBundler = createExecutable(trailsRoot().join("bundler"));
      stubWhich({ bundler: fakeBundler.toString() });
      const pathSet = buildPathSet();

      const bundler = pathSet.bundler();

      expect([bundler, bundler!.isExecutable()]).toEqual([fakeBundler, true]);
    });
  });

  describe("#cached_directories", () => {
    it("includes the full path to the application's node_modules", () => {
      const appName = "foo";
      const app = buildApp({ name: appName });
      const pathSet = buildPathSet({ app });

      const cachedDirectories = pathSet.cachedDirectories();

      expect(cachedDirectories).toContainEqual(trailsRoot().join(appName, "node_modules"));
    });

    describe("when bower.json exists", () => {
      it("includes the full path to bower_components", () => {
        const appName = "foo";
        const app = buildApp({ name: appName });
        const appRoot = trailsRoot().join(appName);
        const pathSet = buildPathSet({ app });
        createFile(appRoot.join("bower.json"));

        const cachedDirectories = pathSet.cachedDirectories();

        expect(cachedDirectories).toContainEqual(trailsRoot().join(appName, "bower_components"));
      });
    });

    describe("when bower.json does not exist", () => {
      it("does not include the path to bower_components", () => {
        const appName = "foo";
        const app = buildApp({ name: appName });
        const pathSet = buildPathSet({ app });

        const cachedDirectories = pathSet.cachedDirectories();

        expect(cachedDirectories).not.toContain(null);
        expect(cachedDirectories).not.toContainEqual(
          trailsRoot().join(appName, "bower_components"),
        );
      });
    });
  });

  function createFile(path: Pathname): Pathname {
    FileUtils.mkpath(path.dirname());
    FileUtils.touch(path.toString());
    return path;
  }

  function createExecutable(path: Pathname): Pathname {
    File.chmod(0o777, createFile(path).toString());
    return path;
  }

  function buildApp({ name = "foo", options = {} }: Partial<TestApp> = {}): TestApp {
    return { name, options };
  }

  function stubWhich(programToPath: Record<string, string | null>): void {
    vi.spyOn(Helpers, "which").mockImplementation((cmd) => programToPath[cmd] ?? null);
  }

  function buildPathSet(options: Partial<PathSetOptions> = {}): PathSet {
    return new PathSet({
      app: buildApp(),
      trailsRoot: trailsRoot(),
      emberCliRoot: emberCliRoot(),
      environment: "test",
      ...options,
    });
  }

  function appRootFor(app: TestApp): Pathname {
    return trailsRoot().join(app.name);
  }

  function emberCliRoot(): Pathname {
    const root = Trails.root()!.join("tmp", "ember-cli-path-set");
    FileUtils.mkpath(root);
    return root;
  }

  function trailsRoot(): Pathname {
    const root = Trails.root()!.join("tmp", "trails");
    FileUtils.mkpath(root);
    return root;
  }

  function removeTemporaryDirectories(): void {
    for (const dir of [trailsRoot(), emberCliRoot()]) {
      if (dir.isExist()) {
        FileUtils.rmRf(dir.toString());
      }
    }
  }

  beforeEach(() => {
    removeTemporaryDirectories();
  });
});
