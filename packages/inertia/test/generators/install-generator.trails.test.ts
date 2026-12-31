import "../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { env, getProcessAdapter, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Generators } from "@blazetrails/trailties/generators";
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

  it("registers what it writes with the after-generate callbacks", async () => {
    FileUtils.cpR(Dir.glob(`${FIXTURES}/dummy/*`), destinationRoot);
    FileUtils.cpR(Dir.glob(`${FIXTURES}/with-vite/*`), destinationRoot);
    const addGeneratedFile = vi.spyOn(Generators, "addGeneratedFile");
    await capture("stdout", () =>
      InstallGenerator.start(
        ["--framework=vue", "--typescript", "--tailwind", "--no-interactive", "--force"],
        { destinationRoot },
      ),
    );
    const files = addGeneratedFile.mock.calls.map(([file]) =>
      File.expandPath(file, destinationRoot).slice(destinationRoot.length + 1),
    );
    expect(files).toEqual(
      expect.arrayContaining([
        "vite.config.ts",
        "app/frontend/entrypoints/application.css",
        "app/frontend/entrypoints/inertia.ts",
        "app/frontend/pages/inertia_example/index.vue",
        "app/frontend/types/index.ts",
      ]),
    );
  });

  it("keeps the pages out of the server's type-aware ESLint rules under --typescript", async () => {
    FileUtils.cpR(Dir.glob(`${FIXTURES}/dummy/*`), destinationRoot);
    FileUtils.cpR(Dir.glob(`${FIXTURES}/with-vite/*`), destinationRoot);
    const config = File.join(destinationRoot, "eslint.config.mjs");
    FileUtils.cp(
      File.expandPath(
        "../../../trailties/lib/generators/trails/app/templates/eslint.config.mjs.tt",
        import.meta.dirname,
      ),
      config,
    );
    File.write(File.join(destinationRoot, "tsconfig.json"), '{\n  "include": ["app"]\n}\n');
    const install = () =>
      capture("stdout", () =>
        InstallGenerator.start(["--framework=vue", "--typescript", "--no-interactive", "--force"], {
          destinationRoot,
        }),
      );
    expect(File.read(config)).not.toContain('ignores: ["app/');
    await install();
    await install();
    expect(File.read(config).match(/ignores: \["app.*/g)).toEqual([
      'ignores: ["app/frontend/**"],',
    ]);
    expect(File.read(config)).toContain(
      '    files: ["**/*.ts"],\n    ignores: ["app/frontend/**"],\n    plugins',
    );
    expect(File.read(File.join(destinationRoot, "tsconfig.json"))).toContain(
      '"exclude": ["app/frontend"]',
    );
  });
});
