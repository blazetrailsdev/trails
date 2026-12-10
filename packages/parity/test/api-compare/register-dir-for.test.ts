import * as path from "path";
import { describe, expect, it } from "vitest";
import { registerDirFor } from "../../lib/api-compare/baseline-json.js";
import type { ParityConfig } from "../../lib/config.js";

const foreignConfig = {
  sources: [],
  eslintManifestDir: "eslint",
  marks: {},
  packages: [
    {
      name: "fixture-pack",
      tsRoot: "packages/fixture-pack/src",
      rubyNamespaces: ["fixturedispatch"],
    },
    { name: "fixture-root", tsRoot: "packages/fixture-root/src", registerDir: "parity" },
  ],
} as unknown as ParityConfig;

describe("registerDirFor", () => {
  const root = path.join(path.sep, "repo");
  const dirs = [
    path.join(root, "packages", "fixture-pack", "parity", "reg"),
    path.join(root, "packages", "fixture-root", "parity", "reg"),
    path.join(root, "parity", "reg"),
  ];

  it("routes a rubyNamespaces key to the package that ports it", () => {
    expect(registerDirFor(path.join("fixturedispatch", "a.json"), dirs, foreignConfig, root)).toBe(
      dirs[0],
    );
  });

  it("routes a one-segment registerDir to the root directory only", () => {
    expect(registerDirFor(path.join("fixture-root", "a.json"), dirs, foreignConfig, root)).toBe(
      dirs[2],
    );
  });

  it("throws for a key no directory holds", () => {
    expect(() =>
      registerDirFor(path.join("fixture-pack", "a.json"), dirs, foreignConfig, root),
    ).toThrow(/no parity package ports register key fixture-pack/);
  });
});
