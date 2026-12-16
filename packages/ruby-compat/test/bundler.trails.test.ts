import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { Bundler, Dir, File, FileUtils, env, setEnv } from "../lib/index.js";

let bundleGemfile: string | undefined;

beforeEach(() => {
  bundleGemfile = env.BUNDLE_GEMFILE;
  setEnv("BUNDLE_GEMFILE", undefined);
});

afterEach(() => {
  setEnv("BUNDLE_GEMFILE", bundleGemfile);
});

async function app(manifest: object): Promise<string> {
  const root = Dir.mktmpdir();
  await File.writeAsync(File.join(root, "package.json"), JSON.stringify(manifest));
  for (const name of ["dep", "dev"]) {
    const dir = File.join(root, "node_modules", "@blazetrails", name);
    await FileUtils.mkdirPAsync(dir);
    await File.writeAsync(File.join(dir, "package.json"), JSON.stringify({ main: "index.js" }));
    await File.writeAsync(
      File.join(dir, "index.js"),
      `(globalThis.bundled ??= []).push(${JSON.stringify(name)});`,
    );
  }
  return root;
}

describe("Bundler.require", () => {
  it("requires dependencies for :default and nothing for :test", async () => {
    const root = await app({
      dependencies: { "@blazetrails/dep": "*" },
      devDependencies: { "@blazetrails/dev": "*" },
    });
    const seen = globalThis as { bundled?: string[] };
    seen.bundled = [];
    await Dir.chdir(root, () => Bundler.require("default"));
    expect(seen.bundled).toEqual(["dep"]);
    seen.bundled = [];
    await Dir.chdir(root, () => Bundler.require("test"));
    expect(seen.bundled).toEqual([]);
  });

  it("skips a dependency with no entry file of its own", async () => {
    const root = await app({
      dependencies: { "@blazetrails/meta": "*", "@blazetrails/dep": "*" },
    });
    const dir = File.join(root, "node_modules", "@blazetrails", "meta");
    await FileUtils.mkdirPAsync(dir);
    await File.writeAsync(File.join(dir, "package.json"), JSON.stringify({ name: "meta" }));
    const seen = globalThis as { bundled?: string[] };
    seen.bundled = [];
    await Dir.chdir(root, () => Bundler.require("default"));
    expect(seen.bundled).toEqual(["dep"]);
  });
});

describe("Bundler.defaultGemfile", () => {
  it("answers BUNDLE_GEMFILE when it is set", async () => {
    const root = await app({});
    const gemfile = File.join(root, "package.json");
    setEnv("BUNDLE_GEMFILE", gemfile);
    await expect(Dir.chdir(Dir.mktmpdir(), () => Bundler.defaultGemfile())).resolves.toBe(gemfile);
  });

  it("expands a relative BUNDLE_GEMFILE against the working directory", async () => {
    const root = await app({});
    setEnv("BUNDLE_GEMFILE", "package.json");
    await expect(Dir.chdir(root, () => Bundler.defaultGemfile())).resolves.toBe(
      File.expandPath("package.json", root),
    );
  });

  it("finds the nearest package.json when BUNDLE_GEMFILE is empty", async () => {
    const root = await app({});
    setEnv("BUNDLE_GEMFILE", "");
    const nested = File.join(root, "app");
    await FileUtils.mkdirPAsync(nested);
    await expect(Dir.chdir(nested, () => Bundler.defaultGemfile())).resolves.toBe(
      File.join(root, "package.json"),
    );
  });
});
