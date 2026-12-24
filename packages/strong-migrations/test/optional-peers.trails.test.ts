import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";

const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^"';]*?\bfrom\s+)?"([^"]+)"/gm;

function loadedBy(entry: string, specifiers: string[] = []): Set<string> {
  const files = [entry];
  const packages = new Set<string>();
  for (const file of files) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(STATIC_IMPORT)) {
      if (specifier.startsWith(".")) {
        const path = resolve(dirname(file), specifier.replace(/\.js$/, ".ts"));
        if (existsSync(path) && !files.includes(path)) files.push(path);
      } else {
        packages.add(specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/"));
        specifiers.push(specifier);
      }
    }
  }
  return packages;
}

const lib = resolve(import.meta.dirname, "../lib");
const manifest = JSON.parse(readFileSync(resolve(lib, "../package.json"), "utf8")) as {
  peerDependenciesMeta: Record<string, unknown>;
};
const optional = Object.keys(manifest.peerDependenciesMeta);

it("imports no optional peer from the root entry", () => {
  const loaded = loadedBy(resolve(lib, "index.ts"));
  expect(loaded).toContain("@blazetrails/activerecord");
  expect(optional.filter((peer) => loaded.has(peer))).toEqual([]);
});

it("imports an optional peer only from the entry that needs it", () => {
  expect(loadedBy(resolve(lib, "trailtie.ts"))).toContain("@blazetrails/trailties");
  expect(loadedBy(resolve(lib, "tasks.ts"))).toContain("@blazetrails/rake");
});

it("imports no database adapter's connection class from the root entry", () => {
  const specifiers: string[] = [];
  loadedBy(resolve(lib, "index.ts"), specifiers);
  expect(specifiers.filter((specifier) => specifier.includes("connection-adapters"))).toEqual([]);
});
