import "../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env, getProcessAdapter, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallGenerator } from "../../lib/generators/inertia/install/install-generator.js";

const FIXTURES = File.expandPath("../fixtures/install-generator", import.meta.dirname);

describe("Inertia::Generators::InstallGenerator", () => {
  let destinationRoot: string;
  let path: string | undefined;

  beforeEach(() => {
    destinationRoot = Dir.mktmpdir();
    const bin = File.join(destinationRoot, "path");
    FileUtils.mkdirP(bin);
    File.write(File.join(bin, "yarn"), `#!${getProcessAdapter().execPath!()}\n`);
    File.chmod(0o755, File.join(bin, "yarn"));
    path = env["PATH"];
    setEnv("PATH", `${bin}:${path}`);
  });

  afterEach(() => {
    setEnv("PATH", path);
    FileUtils.rmRf(destinationRoot);
  });

  it("reports the missing Vite configuration when there is no package.json", async () => {
    const sayStatus = vi.spyOn(InstallGenerator.prototype, "sayStatus");
    await capture("stdout", () =>
      InstallGenerator.start(["--framework=react", "--no-interactive", "--package-manager=yarn"], {
        destinationRoot,
      }).catch(() => {}),
    );
    expect(sayStatus).toHaveBeenCalledWith(
      expect.stringContaining("Could not find a Vite configuration files"),
      null,
    );
  });

  it("adds its plugins to the one-line list `trails new` writes", async () => {
    FileUtils.cpR(Dir.glob(`${FIXTURES}/dummy/*`), destinationRoot);
    FileUtils.cpR(Dir.glob(`${FIXTURES}/with-vite/*`), destinationRoot);
    const config = File.join(destinationRoot, "vite.config.ts");
    File.write(
      config,
      "export default defineConfig({\n  plugins: [RubyPlugin(), trailsPlugin({ server: true })],\n  build: { targets: [] },\n});\n",
    );
    await capture("stdout", () =>
      InstallGenerator.start(["--framework=react", "--no-interactive", "--tailwind", "-q"], {
        destinationRoot,
      }),
    );
    expect(File.read(config)).toContain(
      "  plugins: [\n    tailwindcss(),\n    RubyPlugin(), trailsPlugin({ server: true }),\n    inertia(),\n    react(),\n  ],\n",
    );
  });

  it("loads the Vite configuration before the initializer reads its digest", async () => {
    FileUtils.cpR(Dir.glob(`${FIXTURES}/dummy/*`), destinationRoot);
    FileUtils.cpR(Dir.glob(`${FIXTURES}/with-vite/*`), destinationRoot);
    await capture("stdout", () =>
      InstallGenerator.start(["--framework=react", "--no-interactive", "-q"], { destinationRoot }),
    );
    expect(File.read(File.join(destinationRoot, "config/initializers/inertia-rails.js"))).toMatch(
      /prewarmConfig\(\);\nconst digest = await ViteAssets\.digest\(\);/,
    );
  });
});
