import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { spawnSync } from "node:child_process";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env, getProcessAdapter, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { PluginGenerator } from "../../lib/generators/trails/plugin/plugin-generator.js";
import { TestCase } from "../../lib/generators/test-case.js";
import { Application } from "../../lib/application.js";
import { Trails } from "../../lib/trails.js";
import { expectWorkspaceRanges } from "../support/workspace-ranges.js";

class PluginGeneratorApp extends Application {}
const tmpRoot = Dir.mktmpdir();
const destinationRoot = File.join(tmpRoot, "bukkits");

class PluginGeneratorTest extends TestCase {}
PluginGeneratorTest.destination(destinationRoot);
PluginGeneratorTest.tests(PluginGenerator);
PluginGeneratorTest.arguments([destinationRoot]);
registerSpecType(/^PluginGenerator(Test)?$/, PluginGeneratorTest);
let t: TestCase;

beforeEach((context) => {
  t = context.testCase as TestCase;
  t.prepareDestination();
  Trails.application = PluginGeneratorApp.instance();
});

afterEach(() => {
  vi.restoreAllMocks();
  Trails.application = null;
});

afterAll(async () => {
  await FileUtils.rmRfAsync(tmpRoot);
});

describe("PluginGeneratorTest", () => {
  it("writes the generator's node version in the ci workflow", async () => {
    const before = env.NODE_VERSION;
    setEnv("NODE_VERSION", "1.2.3");
    try {
      await t.runGenerator([destinationRoot]);
    } finally {
      setEnv("NODE_VERSION", before);
    }
    await t.assertFile(".github/workflows/ci.yml", (content: string) => {
      expect(content.match(/node-version: .*/g)).toEqual([
        "node-version: 1.2.3",
        "node-version: 1.2.3",
      ]);
    });
  });

  it("names its directories in kebab-case", async () => {
    const app = File.join(tmpRoot, "some_engine");
    await t.runGenerator([app, "--mountable"]);
    for (const file of [
      "lib/some-engine.ts",
      "lib/some-engine/engine.ts",
      "lib/tasks/some-engine-tasks.rake.ts",
      "app/controllers/some-engine/application-controller.ts",
      "app/views/layouts/some-engine/application.html.tse",
    ])
      expect(File.isExist(File.join(app, file)), file).toBe(true);
    expect(await File.readAsync(File.join(app, "lib/some-engine/engine.ts"))).toContain(
      "SomeEngine",
    );
  });

  it("writes the dependency ranges the workspace's own manifests declare", async () => {
    await capture("stdout", () => t.runGenerator([destinationRoot], { skipInstall: true }));
    await expectWorkspaceRanges(
      JSON.parse(await File.readAsync(File.join(destinationRoot, "package.json"))),
    );
  });

  it("depends on the asset pipeline in a released build", () => {
    const generator = t.generator([destinationRoot], { mountable: true }) as PluginGenerator;
    const names = generator.packageEntries().map((entry) => entry.name);
    expect(names).toContain("@blazetrails/vite-plugin-trails");
  });

  it("depends on every framework the dummy application loads", async () => {
    const generator = t.generator([destinationRoot], { mountable: true }) as PluginGenerator;
    await t.runGenerator([destinationRoot, "--mountable"]);
    const plugin = JSON.parse(await File.readAsync(File.join(destinationRoot, "package.json")));
    const trails = JSON.parse(
      await File.readAsync(File.join(import.meta.dirname, "../../../trails/package.json")),
    );
    const installed = Object.keys({
      ...plugin.dependencies,
      ...("@blazetrails/trails" in plugin.dependencies ? trails.dependencies : {}),
    });
    const loaded = Object.entries(generator["requiredRailties"]())
      .filter(([, required]) => required)
      .map(([railtie]) => railtie.split("/").slice(0, 2).join("/"));
    expect(loaded).toContain("@blazetrails/activestorage");
    expect(installed).toEqual(expect.arrayContaining(loaded));
  });

  it("the dummy application serves its stylesheet through the plugin's vite", async () => {
    for (const flags of [["--mountable"], ["--full"], ["--mountable", "--no-skip-javascript"]]) {
      const app = File.join(tmpRoot, `assets${flags.join("").replaceAll("-", "_")}`);
      await t.runGenerator([app, ...flags]);
      const { dependencies, devDependencies } = JSON.parse(
        await File.readAsync(File.join(app, "package.json")),
      );
      for (const name of [
        "@blazetrails/sqlite3",
        "@blazetrails/trails-tsc",
        "@blazetrails/vite-plugin-trails",
        "@blazetrails/vite-trails",
        "better-sqlite3",
      ]) {
        expect(devDependencies).toHaveProperty([name]);
        expect(dependencies).not.toHaveProperty([name]);
      }
      expect(devDependencies).toHaveProperty("vite-plugin-ruby");
      expect(dependencies).toHaveProperty(["@blazetrails/trails"]);
      const dummyTsconfig = await File.readAsync(File.join(app, "test/dummy/tsconfig.json"));
      expect(dummyTsconfig).toContain('"noEmit": true');
      expect(dummyTsconfig).not.toMatch(/rootDir|"test"/);
      const { all } = JSON.parse(
        await File.readAsync(File.join(app, "test/dummy/config/vite.json")),
      );
      expect(all.packageManager).toBe("pnpm");
      expect(File.isExist(File.join(app, "test/dummy/bin/vite"))).toBe(true);
      expect(File.isExist(File.join(app, "test/dummy/pnpm-workspace.yaml"))).toBe(false);
      expect(await File.readAsync(File.join(app, "test/dummy/vite.config.ts"))).toContain(
        "RubyPlugin()",
      );
      expect(await File.readAsync(File.join(app, ".gitignore"))).toContain(
        "/test/dummy/public/vite*",
      );
    }
  });

  it("the dummy application loads its adapter and vite-trails in production", async () => {
    const root = Dir.mktmpdir(["plugin-production-", ""], File.join(import.meta.dirname, "../.."));
    try {
      const app = File.join(root, "bukkits");
      await t.runGenerator([app, "--mountable"]);
      const { dependencies, devDependencies } = JSON.parse(
        await File.readAsync(File.join(app, "package.json")),
      );
      await FileUtils.mkdirPAsync(File.join(app, "node_modules/@blazetrails"));
      for (const name of Object.keys({ ...dependencies, ...devDependencies })) {
        if (!name.startsWith("@blazetrails/")) continue;
        const dir = name.slice("@blazetrails/".length);
        const target = File.join(import.meta.dirname, "../../..", dir);
        await FileUtils.lnSAsync(File.expandPath(target), File.join(app, "node_modules", name));
      }
      const boot = `const { TopLevel } = await import("@blazetrails/ruby-compat/object");
await import("./test/dummy/config/environment.ts");
const { Trails } = await import("@blazetrails/trailties");
const { SQLite3, ViteTrails } = TopLevel;
const loaded = [SQLite3, ViteTrails].map((constant) => constant !== undefined);
console.log(JSON.stringify([String(Trails.env), Trails.application.isInitialized(), ...loaded]));
`;
      await File.writeAsync(File.join(app, "boot.ts"), boot);
      const run = spawnSync(getProcessAdapter().execPath!(), ["boot.ts"], {
        cwd: app,
        encoding: "utf8",
        env: { PATH: "", TRAILS_ENV: "production", SECRET_KEY_BASE_DUMMY: "1" },
      });
      expect(run.status, run.stdout + run.stderr).toBe(0);
      expect(JSON.parse(run.stdout.trim().split("\n").at(-1)!)).toEqual([
        "production",
        true,
        true,
        true,
      ]);
    } finally {
      await FileUtils.rmRfAsync(root);
    }
  }, 120_000);

  it("--skip-gemspec lists every package under dependencies", async () => {
    await t.runGenerator([destinationRoot, "--mountable", "--skip-gemspec"]);
    const { dependencies } = JSON.parse(
      await File.readAsync(File.join(destinationRoot, "package.json")),
    );
    for (const name of ["@blazetrails/trails", "@blazetrails/vite-trails", "better-sqlite3"])
      expect(dependencies).toHaveProperty([name]);
  });

  it.each(["--skip-asset-pipeline", "--api"])(
    "%s leaves vite-trails out of the plugin and its dummy application",
    async (flag) => {
      await t.runGenerator([destinationRoot, "--mountable", flag]);
      await t.assertFile("package.json", (content: string) => {
        expect(content).not.toMatch(/"(@blazetrails\/vite-trails|vite-plugin-ruby)"/);
      });
      t.assertNoFile("test/dummy/config/vite.json");
      t.assertNoFile("test/dummy/bin/vite");
      await t.assertFile("test/dummy/vite.config.ts", (content: string) => {
        expect(content).not.toContain("RubyPlugin");
      });
      await t.assertFile(".gitignore", (content: string) => {
        expect(content).not.toContain("public/vite*");
      });
    },
  );

  it("dev option depends on the gemspec packages through the checkout", async () => {
    const generator = t.generator([destinationRoot], { dev: true }) as PluginGenerator;
    const installCommands: string[] = [];
    generator.installCommand = async (command: string) => {
      installCommands.push(command);
      if (command.startsWith("exec trails"))
        await PluginGenerator.prototype.targetTrailsPrerelease.call(generator);
    };
    vi.spyOn(getProcessAdapter(), "exit").mockImplementation((() => undefined) as never);
    await capture("stdout", () => generator.invokeAll());
    expect(installCommands[0]).toBe("install");
    expect(installCommands[1]).toMatch(/^exec trails plugin new /);
    const { dependencies } = JSON.parse(File.read(File.join(destinationRoot, "package.json"))) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(dependencies)).toContain("@blazetrails/activerecord");
    expect(Object.keys(dependencies)).toContain("@blazetrails/trailties");
    expect(Object.keys(dependencies)).not.toContain("@blazetrails/solid-queue");
    const specs = Object.entries(dependencies)
      .filter(([name]) => name.startsWith("@blazetrails/"))
      .map(([, spec]) => spec);
    for (const spec of specs) expect(spec).toMatch(/^file:/);
  }, 120_000);
});
