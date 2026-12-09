import { describe, it, expect } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  declaredDependencies,
  moduleSpecifiers,
  nodeBuiltinImports,
  nodeBuiltinNamed,
} from "./ruby-compat-leaf.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = path.join(HERE, "..", "packages", "ruby-compat");

/** The platform adapters' Node bootstrap, reduced to the shape the guard sees. */
const NODE_BOOTSTRAP = [
  "export function nodeFs() {",
  "  if (typeof globalThis.process === 'undefined') return null;",
  "  if (!globalThis.process.versions?.node) return null;",
  "  const builtin = globalThis.process.getBuiltinModule?.('node:crypto');",
  "  if (builtin) return builtin;",
  "  if (typeof require === 'undefined') return null;",
  "  return require('node:module').createRequire('file:///activesupport')('node:fs');",
  "}",
].join("\n");

describe("ruby-compat leaf guard", () => {
  it("names the Node builtin a specifier imports, and nothing else", () => {
    expect(nodeBuiltinNamed("node:fs")).toBe("fs");
    expect(nodeBuiltinNamed("fs/promises")).toBe("fs");
    expect(nodeBuiltinNamed("crypto")).toBe("crypto");
    expect(nodeBuiltinNamed("./hash.js")).toBeNull();
    expect(nodeBuiltinNamed("vitest")).toBeNull();
  });

  it("reads every module specifier, not just the `from` ones", () => {
    const source = [
      'import { readFile } from "node:fs/promises";',
      'import "node:fs";',
      'export * from "node:os";',
      'export { join } from "node:path";',
      'const p = await import("./range.js");',
      'const c = require("node:crypto");',
    ].join("\n");
    expect(moduleSpecifiers(source)).toEqual([
      { specifier: "node:fs/promises", kind: "static" },
      { specifier: "node:fs", kind: "static" },
      { specifier: "node:os", kind: "static" },
      { specifier: "node:path", kind: "static" },
      { specifier: "./range.js", kind: "dynamic" },
      { specifier: "node:crypto", kind: "require" },
    ]);
  });

  it("flags a static Node import and allows a guarded require of the same builtin", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "ruby-compat-leaf-"));
    await mkdir(path.join(dir, "dist"), { recursive: true });
    await writeFile(path.join(dir, "dist", "guarded.js"), NODE_BOOTSTRAP);
    expect(await nodeBuiltinImports(dir)).toEqual([]);

    await writeFile(path.join(dir, "dist", "static.js"), 'import "node:fs";\n');
    await writeFile(path.join(dir, "dist", "dynamic.js"), 'await import("node:os");\n');
    expect(await nodeBuiltinImports(dir)).toEqual([
      { file: "dynamic.js", specifier: "node:os", kind: "dynamic", builtin: "os" },
      { file: "static.js", specifier: "node:fs", kind: "static", builtin: "fs" },
    ]);

    await rm(dir, { recursive: true, force: true });
  });

  it("no built ruby-compat runtime module imports a Node builtin", async () => {
    expect(await nodeBuiltinImports(PACKAGE_DIR)).toEqual([]);
  });

  it("ruby-compat declares no dependencies or peerDependencies", async () => {
    expect(await declaredDependencies(PACKAGE_DIR)).toEqual([]);
  });

  it("ruby-compat's runtime sources compile in a program @types/node cannot reach", async () => {
    const runtime = JSON.parse(await readFile(path.join(PACKAGE_DIR, "tsconfig.json"), "utf-8"));
    expect(runtime.compilerOptions.types).toEqual([]);
    expect(runtime.include).toEqual(["lib"]);
    expect(runtime.exclude).toBeUndefined();

    const tests = JSON.parse(await readFile(path.join(PACKAGE_DIR, "tsconfig.test.json"), "utf-8"));
    expect(tests.include).toEqual(["test", "test-setup"]);
    expect(tests.references).toEqual([{ path: "./tsconfig.json" }]);

    const root = JSON.parse(await readFile(path.join(HERE, "..", "tsconfig.json"), "utf-8"));
    expect(root.references).toContainEqual({ path: "packages/ruby-compat/tsconfig.test.json" });
  });
});
