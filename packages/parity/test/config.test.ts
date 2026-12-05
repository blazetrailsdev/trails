import * as path from "path";
import { describe, expect, it } from "vitest";

import {
  MANIFEST_PACKAGES,
  PACKAGES,
  ROOT_DIR,
  TS_ONLY_PACKAGES,
} from "../lib/api-compare/config.js";
import { findParityConfig, loadParityConfig, packageTestGlobs } from "../lib/config.js";
import parityConfig from "../../../parity.config.mjs";

const FIXTURE = path.join(import.meta.dirname, "fixtures/parity-config");

describe("findParityConfig", () => {
  it("finds the config in the working directory itself", async () => {
    expect(await findParityConfig(FIXTURE)).toBe(path.join(FIXTURE, "parity.config.ts"));
  });

  it("finds the repository's parity.config.mts from inside a package", async () => {
    expect(await findParityConfig(import.meta.dirname)).toBe(
      path.join(ROOT_DIR, "parity.config.mts"),
    );
  });

  it("answers null above every config", async () => {
    expect(await findParityConfig(path.parse(ROOT_DIR).root)).toBeNull();
  });
});

describe("loadParityConfig", () => {
  it("answers the config's default export", async () => {
    const config = await loadParityConfig(FIXTURE);
    expect(config.packages.map((pkg) => pkg.name)).toEqual(["fixture-gem"]);
    expect(packageTestGlobs(config.packages[0])).toEqual([
      "packages/fixture-gem/test/**/*.test.ts",
      "packages/fixture-gem/test/**/behaviors/*-behavior.ts",
    ]);
  });
});

describe("parity.config.mts", () => {
  it("gives every compared source package a TS root", () => {
    const named = parityConfig.packages.map((pkg) => pkg.name);
    for (const pkg of PACKAGES) expect(named).toContain(pkg);
  });

  it("marks ruby-compat as its one TS-only package", () => {
    expect([...TS_ONLY_PACKAGES]).toEqual(["ruby-compat"]);
  });

  it("projects privates only onto packages with a Ruby side", () => {
    for (const pkg of MANIFEST_PACKAGES) expect(PACKAGES).toContain(pkg);
  });

  it("names each package once", () => {
    const names = parityConfig.packages.map((pkg) => pkg.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
