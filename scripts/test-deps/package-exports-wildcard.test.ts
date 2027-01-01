// Guard: a package whose `exports` end in a `./*` wildcard must resolve a
// subpath spelled with its `.js` extension, the spelling every explicit entry
// uses. `./*` alone binds `*` to `foo.js` and maps it to `dist/foo.js.js` /
// `dist/foo.js.d.ts`; the `./*.js` pattern ahead of it binds the stem. Checked
// against the built `dist/`, not a tsconfig `paths` alias.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ModuleKind, ModuleResolutionKind } from "typescript/sync";
import { describe, expect, it } from "vitest";
import { tsApi } from "../../packages/parity/lib/parse-source.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PACKAGES = path.join(ROOT, "packages");

const wildcardPackages = readdirSync(PACKAGES).filter((dir) => {
  const file = path.join(PACKAGES, dir, "package.json");
  if (!existsSync(file)) return false;
  const exports = JSON.parse(readFileSync(file, "utf8")).exports;
  return exports != null && typeof exports === "object" && "./*" in exports;
});

/** The first module of `dist` that the package does not withhold with a `null` export. */
function firstModule(dist: string, exports: Record<string, unknown>, dir = ""): string | undefined {
  const here = path.join(dist, dir);
  const top = readdirSync(here)
    .filter((f) => f.endsWith(".js") && f !== "index.js" && existsSync(path.join(here, f)))
    .filter((f) => exports[`./${path.posix.join(dir, f)}`] !== null)
    .sort()[0];
  if (top !== undefined) return path.posix.join(dir, top);
  for (const sub of readdirSync(here, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()) {
    const found = firstModule(dist, exports, path.posix.join(dir, sub));
    if (found !== undefined) return found;
  }
  return undefined;
}

const resolver = tsApi().createModuleResolver({
  module: ModuleKind.NodeNext,
  moduleResolution: ModuleResolutionKind.NodeNext,
});

function resolveTypes(specifier: string): string | undefined {
  return resolver.resolveModuleName(specifier, ROOT, ModuleKind.ESNext).resolvedModule
    ?.resolvedFileName;
}

describe("package exports `./*` wildcard", () => {
  it("resolves @blazetrails/activerecord/connection-adapters/abstract-mysql-adapter.js", () => {
    const specifier = "@blazetrails/activerecord/connection-adapters/abstract-mysql-adapter.js";
    const require = createRequire(path.join(ROOT, "index.js"));
    expect(require.resolve(specifier)).toMatch(
      /dist\/connection-adapters\/abstract-mysql-adapter\.js$/,
    );
    expect(resolveTypes(specifier)).toMatch(/abstract-mysql-adapter\.d\.ts$/);
  });

  it.each(wildcardPackages)("%s resolves a .js subpath through its wildcard", (dir) => {
    const pkg = JSON.parse(readFileSync(path.join(PACKAGES, dir, "package.json"), "utf8"));
    const dist = path.join(PACKAGES, dir, "dist");
    const file = existsSync(dist) ? firstModule(dist, pkg.exports) : undefined;
    expect(file, `${dir} has no built dist/`).toBeDefined();
    const specifier = `${pkg.name}/${file}`;
    const require = createRequire(path.join(PACKAGES, dir, "package.json"));
    expect(require.resolve(specifier)).toBe(path.join(dist, file!));
  });
});
