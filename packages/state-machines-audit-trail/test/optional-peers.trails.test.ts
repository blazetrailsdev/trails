import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";

const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^"';]*?\bfrom\s+)?"([^"]+)"/gm;

function loadedBy(entry: string): Set<string> {
  const files = [entry];
  const packages = new Set<string>();
  for (const file of files) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(STATIC_IMPORT)) {
      if (specifier.startsWith(".")) {
        const path = resolve(dirname(file), specifier.replace(/\.js$/, ".ts"));
        if (existsSync(path) && !files.includes(path)) files.push(path);
      } else {
        packages.add(specifier.split("/", 2).join("/"));
      }
    }
  }
  return packages;
}

const lib = resolve(import.meta.dirname, "../lib");

it("imports trailties only from the trailtie", () => {
  expect(loadedBy(resolve(lib, "audit-trail.ts"))).not.toContain("@blazetrails/trailties");
  expect(loadedBy(resolve(lib, "audit-trail/trailtie.ts"))).toContain("@blazetrails/trailties");
});
