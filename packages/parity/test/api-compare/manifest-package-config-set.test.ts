import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { rubyApiInputs } from "../../lib/api-compare/build-freshness.js";
import { ROOT_DIR } from "../../lib/api-compare/config.js";
import { railsOutputFresh } from "../../lib/api-compare/orchestrate.js";

const RUBY_SCRIPT = path.join(__dirname, "../../lib/api-compare/extract-ruby-api.rb");

describe("manifest freshness sees a removed package config", { timeout: 30_000 }, () => {
  let root: string;
  let manifest: string;

  function rubyFresh(): boolean {
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      print ruby_api_output_fresh?(${JSON.stringify(manifest)})
    `;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PARITY_CONFIG_PATH: path.join(root, "parity.config.ts"),
    };
    delete env.LOCKFILE_PATH;
    return execFileSync("ruby", ["-e", driver], { encoding: "utf-8", env }) === "true";
  }

  function rubyPackageConfigs(): string[] {
    const driver = `
      require_relative ${JSON.stringify(RUBY_SCRIPT)}
      print JSON.generate(ruby_api_package_configs)
    `;
    const env = { ...process.env, PARITY_CONFIG_PATH: path.join(root, "parity.config.ts") };
    return JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8", env }));
  }

  function tsFresh(): Promise<boolean> {
    const inputs = [
      "parity.config.ts",
      "packages/alpha/parity.config.ts",
      "packages/beta/parity.config.ts",
    ]
      .map((f) => path.join(root, f))
      .filter((f) => fs.existsSync(f));
    return railsOutputFresh(manifest, inputs, root);
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "pkg-config-set-"));
    fs.writeFileSync(path.join(root, "parity.config.ts"), "export default {};\n");
    for (const dir of ["alpha", "beta"]) {
      fs.mkdirSync(path.join(root, "packages", dir), { recursive: true });
      fs.writeFileSync(
        path.join(root, "packages", dir, "parity.config.ts"),
        "export default {};\n",
      );
    }
    manifest = path.join(root, "rails-api.json");
    const header = { source: "ruby", packageConfigs: rubyPackageConfigs(), packages: {} };
    fs.writeFileSync(manifest, JSON.stringify(header, null, 2));
    const future = new Date(Date.now() + 60_000);
    fs.utimesSync(manifest, future, future);
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it("records the package configs relative to the root", () => {
    expect(rubyPackageConfigs()).toEqual([
      "packages/alpha/parity.config.ts",
      "packages/beta/parity.config.ts",
    ]);
  });

  it("calls an untouched manifest fresh in both gates", async () => {
    expect(rubyFresh()).toBe(true);
    expect(await tsFresh()).toBe(true);
  });

  it("calls the manifest stale in both gates once a package config is deleted", async () => {
    fs.rmSync(path.join(root, "packages/beta/parity.config.ts"));
    expect(rubyFresh()).toBe(false);
    expect(await tsFresh()).toBe(false);
  });

  it("calls a manifest recording no package configs stale", async () => {
    fs.writeFileSync(manifest, JSON.stringify({ source: "ruby", packages: {} }, null, 2));
    expect(await tsFresh()).toBe(false);
  });
});

it("both gates over the Ruby manifest hash the same inputs, the path resolvers among them", () => {
  const driver = `
    require_relative ${JSON.stringify(RUBY_SCRIPT)}
    print JSON.generate(ruby_api_inputs.map { |f| File.expand_path(f) })
  `;
  const env = {
    ...process.env,
    LOCKFILE_PATH: path.join(ROOT_DIR, "vendor/sources.lock.json"),
    PARITY_CONFIG_PATH: path.join(ROOT_DIR, "parity.config.ts"),
  };
  const inputs = JSON.parse(execFileSync("ruby", ["-e", driver], { encoding: "utf-8", env }));
  expect(inputs).toEqual(rubyApiInputs());
  expect(inputs).toContain(path.join(ROOT_DIR, "packages/parity/lib/vendored-sources.ts"));
});
