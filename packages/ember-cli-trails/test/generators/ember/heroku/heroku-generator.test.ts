import "../../../trails-helper.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { App, EmberCli, type AppOptions } from "@blazetrails/ember-cli-trails";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Trails } from "@blazetrails/trailties";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { HerokuGenerator } from "../../../../lib/generators/ember/heroku/heroku-generator.js";
import type {} from "@blazetrails/vitest-matchers";

const OUTPUT_DIRECTORY = Trails.root()!.join("tmp", "generator_test_output");

class HerokuGeneratorTest extends TestCase {}
HerokuGeneratorTest.tests(HerokuGenerator);
HerokuGeneratorTest.destination(OUTPUT_DIRECTORY.toString());
registerSpecType(/^EmberCli::HerokuGenerator$/, HerokuGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
});

describe("EmberCli::HerokuGenerator", () => {
  describe("without yarn enabled", () => {
    it("does not generate a root-level yarn.lock", async () => {
      setupDestination();
      configureApplication({ packageManager: "npm" });

      await t.runGenerator();

      t.assertNoFile("yarn.lock");
    });
  });

  describe("with yarn enabled", () => {
    it("generates a root-level yarn.lock", async () => {
      setupDestination();
      configureApplication({ packageManager: "yarn" });

      await t.runGenerator();

      await t.assertFile("yarn.lock");
    });
  });

  describe("without pnpm enabled", () => {
    it("does not generate a root-level pnpm-lock.yaml", async () => {
      setupDestination();
      configureApplication({ packageManager: "npm" });

      await t.runGenerator();

      t.assertNoFile("pnpm-lock.yaml");
    });
  });

  describe("with pnpm enabled", () => {
    it("generates a root-level pnpm-lock.yaml", async () => {
      setupDestination();
      configureApplication({ packageManager: "pnpm" });

      await t.runGenerator();

      await t.assertFile("pnpm-lock.yaml");
    });
  });

  describe("Gemfile", () => {
    it("leaves the Gemfile untouched", async () => {
      setupDestination();
      configureApplication();

      await t.runGenerator();

      expect(await gemfileContents()).toBe("");
    });

    function gemfileContents(): Promise<string> {
      return destinationRoot().join("Gemfile").read();
    }
  });

  describe("package.json", () => {
    it("includes the root directory node_modules", async () => {
      setupDestination();
      configureApplication();

      await t.runGenerator();

      expect(await cacheDirectoriesFromPackageJson()).toContain("node_modules");
    });

    describe("when no Ember application depends on bower", () => {
      it("does not include bower as a dependency", async () => {
        setupDestination();
        dependOnBower(false);
        configureApplication();

        await t.runGenerator();

        expect(Object.keys(await packageJson())).not.toContain("dependencies");
        expectNotToIncludeBower(await cacheDirectoriesFromPackageJson());
      });
    });

    describe("when an Ember application depends on bower", () => {
      it("includes bower as a dependency", async () => {
        setupDestination();
        dependOnBower(true);
        configureApplication();

        await t.runGenerator();

        expect(await dependenciesFromPackageJson()).toInclude({ bower: "*" });
        expectToIncludeBower(await cacheDirectoriesFromPackageJson());
      });
    });

    describe("engines", () => {
      it("pins the NodeJS version the Ember applications declare", async () => {
        setupDestination();
        configureApplications({ nodeEngine: ">= 20.19.0" });

        await t.runGenerator();

        expect((await packageJson())["engines"]).toEqual({ node: ">= 20.19.0" });
      });

      it("omits engines when no Ember application declares one", async () => {
        setupDestination();
        configureApplications({ nodeEngine: null });

        await t.runGenerator();

        expect(Object.keys(await packageJson())).not.toContain("engines");
      });

      it("omits engines when the Ember applications disagree", async () => {
        setupDestination();
        configureApplications({ nodeEngine: ">= 20.19.0" }, { nodeEngine: ">= 22.0.0" });

        await t.runGenerator();

        expect(Object.keys(await packageJson())).not.toContain("engines");
      });
    });

    describe("packageManager", () => {
      it("pins the package manager the Ember applications declare", async () => {
        setupDestination();
        configureApplications({ packageManagerSpec: "pnpm@10.0.0" });

        await t.runGenerator();

        expect((await packageJson())["packageManager"]).toBe("pnpm@10.0.0");
      });

      it("omits packageManager when no Ember application declares one", async () => {
        setupDestination();
        configureApplications({ packageManagerSpec: null });

        await t.runGenerator();

        expect(Object.keys(await packageJson())).not.toContain("packageManager");
      });

      it("omits packageManager when the Ember applications disagree", async () => {
        setupDestination();
        configureApplications(
          { packageManagerSpec: "pnpm@10.0.0" },
          { packageManagerSpec: "pnpm@9.0.0" },
        );

        await t.runGenerator();

        expect(Object.keys(await packageJson())).not.toContain("packageManager");
      });
    });

    function configureApplications(
      ...attributes: { nodeEngine?: string | null; packageManagerSpec?: string | null }[]
    ): void {
      const apps = attributes.map(({ nodeEngine = null, packageManagerSpec = null }) => ({
        isBower: () => false,
        cachedDirectories: () => [],
        nodeEngine: async () => nodeEngine,
        packageManagerSpec: async () => packageManagerSpec,
        isPnpm: () => false,
        isYarn: () => false,
      }));

      stubApps(Object.fromEntries(apps.map((app, i) => [`app-${i}`, app])));
    }

    function expectToIncludeBower(directories: string[]): void {
      expect(directories).toContainEqual(expect.stringMatching(/bower_components/));
    }

    function expectNotToIncludeBower(directories: string[]): void {
      expect(directories).not.toContainEqual(expect.stringMatching(/bower_components/));
    }

    function dependOnBower(bowerEnabled: boolean): void {
      vi.spyOn(App.prototype, "isBower").mockReturnValue(bowerEnabled);

      vi.spyOn(App.prototype, "cachedDirectories").mockReturnValue(cachedDirectories(bowerEnabled));
    }

    function cachedDirectories(bowerEnabled: boolean): Pathname[] {
      if (bowerEnabled) {
        return [OUTPUT_DIRECTORY.join("bower_components")];
      } else {
        return [];
      }
    }

    async function cacheDirectoriesFromPackageJson(): Promise<string[]> {
      return (await packageJson())["cacheDirectories"] as string[];
    }

    async function dependenciesFromPackageJson(): Promise<object> {
      return (await packageJson())["dependencies"] as object;
    }

    async function packageJson(): Promise<Record<string, unknown>> {
      return JSON.parse(await packageJsonContents()) as Record<string, unknown>;
    }

    function packageJsonContents(): Promise<string> {
      return destinationRoot().join("package.json").read();
    }
  });

  function stubApps(apps: Record<string, object>): void {
    vi.spyOn(EmberCli, "apps").mockReturnValue(new Map(Object.entries(apps)) as never);
  }

  function configureApplication(options: AppOptions = {}): void {
    const app = new App("my-app", options);

    stubApps({ "my-app": app });
  }

  function setupDestination(): void {
    t.prepareDestination();

    createEmptyGemfile();
  }

  function createEmptyGemfile(): void {
    FileUtils.touch(destinationRoot().join("Gemfile").toString());
  }

  function destinationRoot(): Pathname {
    return new Pathname(OUTPUT_DIRECTORY);
  }
});
