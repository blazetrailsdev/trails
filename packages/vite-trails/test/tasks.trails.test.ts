import { Task } from "@blazetrails/rake";
import { Dir, File, FileUtils, Pathname } from "@blazetrails/ruby-compat";
import { ViteAssets } from "@blazetrails/vite-assets";
import { CLI } from "@blazetrails/vite-assets/cli.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("vite.rake", () => {
  let rootDir: Pathname;

  beforeEach(async () => {
    rootDir = new Pathname(new URL("../tmp/", import.meta.url).pathname).join(crypto.randomUUID());
    const frameworkDir = rootDir.join("node_modules/@blazetrails/trailties");
    await FileUtils.mkdirPAsync(frameworkDir.toString());
    await File.writeAsync(
      frameworkDir.join("package.json").toString(),
      JSON.stringify({ name: "@blazetrails/trailties", version: "0.1.0" }),
    );
  });

  function stubRun() {
    return vi
      .spyOn(
        CLI.Install.prototype as unknown as {
          runWithCapture(command: string, options: object): unknown;
        },
        "runWithCapture",
      )
      .mockResolvedValue(undefined);
  }

  async function install(times = 1): Promise<void> {
    await Dir.chdir(rootDir.toString(), async () => {
      await ViteAssets.reloadWith({
        root: rootDir.toString(),
        mode: "development",
      }).prewarmConfig();
      await import("../lib/tasks/vite.rake.js");
      const task = await Task.get("vite:install");
      for (let i = 0; i < times; i++) await task.execute();
    });
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    await FileUtils.rmRfAsync(rootDir.toString());
  });

  it("enhances vite:verify_install with environment", async () => {
    const dummy = rootDir.join("test/dummy").toString();
    await FileUtils.mkdirPAsync(dummy);
    await Dir.chdir(dummy, () => import("../lib/tasks/vite.rake.js"));
    expect((await Task.get("vite:verify-install")).prerequisites).toContain("environment");
  });

  it("vite:install adds vite-plugin-ruby to the generated vite.config.ts, once", async () => {
    const run = stubRun();
    const config = rootDir.join("vite.config.ts").toString();
    await File.writeAsync(
      config,
      `import { other } from "./other.ts";\nexport default { plugins: [other({ server: true })] };\n`,
    );
    await File.writeAsync(
      rootDir.join("package.json").toString(),
      `{ "type": "module", "devDependencies": { "vite": "^8.0.0" } }`,
    );
    const application = rootDir.join("config/application.ts").toString();
    await FileUtils.mkdirPAsync(rootDir.join("config").toString());
    await FileUtils.mkdirPAsync(rootDir.join("app/javascript").toString());
    await File.writeAsync(
      application,
      `import "./boot.ts";\n\nimport "@blazetrails/trailties/all";\n\nawait 0;\n`,
    );
    await install(2);

    expect(await File.readAsync(application)).toBe(
      `import type {} from "@blazetrails/vite-trails";\nimport "./boot.ts";\n\nimport "@blazetrails/trailties/all";\n\nawait 0;\n`,
    );
    expect(run).toHaveBeenCalledWith(
      `npm add -D vite@${ViteAssets.DEFAULT_VITE_VERSION} vite-plugin-ruby@${ViteAssets.DEFAULT_PLUGIN_VERSION}`,
      { stdinData: "\n" },
    );
    expect(await File.readAsync(config)).toBe(
      `import RubyPlugin from "vite-plugin-ruby";\nimport { other } from "./other.ts";\nexport default { plugins: [RubyPlugin(), other({ server: true })] };\n`,
    );
    expect(await File.readAsync(rootDir.join("config/vite.json").toString())).toContain(
      `"sourceCodeDir": "app/javascript"`,
    );
    expect(await File.readAsync(rootDir.join("Procfile.dev").toString())).toContain(
      "vite: bin/vite dev",
    );
  });

  it("vite:install runs in an app with no package.json", async () => {
    const run = stubRun();

    await install();

    expect(run).toHaveBeenCalledOnce();
    expect(await File.readAsync(rootDir.join("vite.config.ts").toString())).toContain(
      "RubyPlugin()",
    );
  });

  it("vite:install runs in an app that is not an ES module", async () => {
    stubRun();
    await File.writeAsync(rootDir.join("package.json").toString(), "{}");

    await install();

    expect(await File.readAsync(rootDir.join("vite.config.mts").toString())).toContain(
      "RubyPlugin()",
    );
  });

  it("vite:install adds RubyPlugin to the empty plugins of an app without an asset pipeline", async () => {
    stubRun();
    const config = rootDir.join("vite.config.ts").toString();
    await File.writeAsync(config, "export default { plugins: [] };\n");

    await install();

    expect(await File.readAsync(config)).toMatch(/plugins: \[RubyPlugin\(\),? ?\]/);
  });

  it("vite:install leaves a vite.config.ts whose plugins it cannot find", async () => {
    stubRun();
    const config = rootDir.join("vite.config.ts").toString();
    await File.writeAsync(config, "export default { plugins: list() };\n");

    await install();

    expect(await File.readAsync(config)).toBe("export default { plugins: list() };\n");
  });
});
