import { File } from "@blazetrails/ruby-compat/file";
import { expect, it } from "vitest";

const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^"';]*?\bfrom\s+)?"([^"]+)"/gm;
const RAILTIE = /^registerRailtie\(.*$/gm;
const DYNAMIC_IMPORT = /\bimport\(\s*["'`]([^"'`]+)["'`]/g;

async function loadedBy(entry: string): Promise<Set<string>> {
  const files = [entry];
  const packages = new Set<string>();
  for (const file of files) {
    const source = (await File.read(file)).replace(RAILTIE, "");
    for (const [, specifier] of [
      ...source.matchAll(STATIC_IMPORT),
      ...source.matchAll(DYNAMIC_IMPORT),
    ]) {
      if (specifier.startsWith(".")) {
        const path = File.expandPath(specifier.replace(/\.js$/, ".ts"), File.dirname(file));
        if (!files.includes(path)) files.push(path);
      } else {
        packages.add(specifier.split("/", specifier.startsWith("@") ? 2 : 1).join("/"));
      }
    }
  }
  return packages;
}

it("imports no package but the required ones from the root entry", async () => {
  const root = File.expandPath("..", import.meta.dirname);
  const manifest = JSON.parse(await File.read(File.join(root, "package.json"))) as {
    dependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    peerDependenciesMeta: Record<string, { optional: boolean }>;
  };
  const required = ["@blazetrails/date", "@blazetrails/rack", "@blazetrails/ruby-compat"];
  expect(Object.keys(manifest.dependencies)).toEqual(required);
  expect(
    Object.keys(manifest.peerDependencies).filter(
      (peer) => !manifest.peerDependenciesMeta[peer]?.optional,
    ),
  ).toEqual([]);

  const loaded = await loadedBy(File.join(root, "lib/flipper.ts"));
  expect(loaded).toContain("@blazetrails/ruby-compat");
  expect([...loaded].filter((name) => !required.includes(name))).toEqual([]);
});
