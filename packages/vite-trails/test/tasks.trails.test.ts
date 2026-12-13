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

  afterEach(async () => {
    vi.restoreAllMocks();
    await FileUtils.rmRfAsync(rootDir.toString());
  });

  it("enhances vite:verify_install with environment", async () => {
    await Dir.chdir(rootDir.toString(), () => import("../lib/tasks/vite.rake.js"));
    expect((await Task.get("vite:verify_install")).prerequisites).toContain("environment");
  });

  it("vite:install adds vite-plugin-ruby to the generated vite.config.ts, once", async () => {
    vi.spyOn(
      CLI.Install.prototype as unknown as { installJsPackages(): unknown },
      "installJsPackages",
    ).mockResolvedValue(undefined);
    const config = rootDir.join("vite.config.ts").toString();
    await File.writeAsync(
      config,
      `import { trailsPlugin } from "@blazetrails/vite-plugin-trails";\nexport default { plugins: [trailsPlugin({ server: true })] };\n`,
    );
    await File.writeAsync(rootDir.join("package.json").toString(), `{ "type": "module" }`);
    await Dir.chdir(rootDir.toString(), async () => {
      await ViteAssets.reloadWith({
        root: rootDir.toString(),
        mode: "development",
      }).prewarmConfig();
      await import("../lib/tasks/vite.rake.js");
      const task = await Task.get("vite:install");
      await task.execute();
      await task.execute();
    });

    expect(await File.readAsync(config)).toBe(
      `import RubyPlugin from "vite-plugin-ruby";\nimport { trailsPlugin } from "@blazetrails/vite-plugin-trails";\nexport default { plugins: [RubyPlugin(), trailsPlugin({ server: true })] };\n`,
    );
    expect(await File.readAsync(rootDir.join("config/vite.json").toString())).toContain(
      `"sourceCodeDir": "app/javascript"`,
    );
    expect(await File.readAsync(rootDir.join("Procfile.dev").toString())).toContain(
      "vite: bin/vite dev",
    );
  });
});
