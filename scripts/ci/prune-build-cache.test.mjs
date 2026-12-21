import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pruneBuild } from "./prune-build-cache.mjs";

const outputs = (stem) => [`${stem}.js`, `${stem}.js.map`, `${stem}.d.ts`, `${stem}.d.ts.map`];

describe("pruneBuild", () => {
  let dir;
  const write = (...files) => {
    for (const [file, content = ""] of files.map((f) => [f].flat())) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    }
  };
  const prune = () =>
    pruneBuild(dir)
      .map((file) => path.relative(dir, file))
      .sort();
  const buildinfo = (options, ...fileNames) => JSON.stringify({ fileNames, options });

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "prune-build-cache-"));
    writeFileSync(path.join(dir, "tsconfig.json"), "{}");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("keeps the dist of a package tsc does not build", () => {
    rmSync(path.join(dir, "tsconfig.json"));
    write("dist/index.mjs", "dist/libxml2raw.mjs");
    expect(prune()).toEqual([]);
  });

  it("removes the outputs of a source that was deleted since the saved build", () => {
    write("lib/kept.ts", ...outputs("dist/kept"), ...outputs("dist/sub/gone"), [
      "tsconfig.tsbuildinfo",
      buildinfo({ rootDir: "./lib", outDir: "./dist" }, "./lib/kept.ts", "./lib/sub/gone.ts"),
    ]);
    expect(prune()).toEqual(outputs("dist/sub/gone").sort());
    for (const file of outputs("dist/kept")) expect(existsSync(path.join(dir, file))).toBe(true);
  });

  it("removes a file the buildinfo does not account for", () => {
    write("lib/kept.ts", "lib/later.ts", "dist/kept.js", "dist/later.js", "dist/templates/app.tt", [
      "tsconfig.tsbuildinfo",
      buildinfo({ rootDir: "./lib", outDir: "./dist" }, "./lib/kept.ts"),
    ]);
    expect(prune()).toEqual(["dist/later.js", "dist/templates/app.tt"]);
  });

  it("reads a buildinfo inside the output directory and a separate declarationDir", () => {
    write("test/a.test.ts", "dist-test/test/a.test.js", "dist-test/types/test/a.test.d.ts", [
      "dist-test/tsconfig.test.tsbuildinfo",
      buildinfo({ rootDir: "..", outDir: "./", declarationDir: "./types" }, "../test/a.test.ts"),
    ]);
    expect(prune()).toEqual([]);
    rmSync(path.join(dir, "test/a.test.ts"));
    expect(prune()).toEqual(["dist-test/test/a.test.js", "dist-test/types/test/a.test.d.ts"]);
    expect(existsSync(path.join(dir, "dist-test/tsconfig.test.tsbuildinfo"))).toBe(true);
  });

  it("does nothing on a cache miss", () => {
    write("lib/a.ts");
    expect(prune()).toEqual([]);
  });
});
