import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface Project {
  files: string[];
  references: string[];
}

function loadProjects(): Map<string, Project> {
  const projects = new Map<string, Project>();
  const visit = (config: string) => {
    if (projects.has(config)) return;
    const parsed = ts.parseJsonSourceFileConfigFileContent(
      ts.readJsonConfigFile(config, ts.sys.readFile),
      ts.sys,
      path.dirname(config),
      undefined,
      config,
    );
    const references = (parsed.projectReferences ?? []).map((reference) =>
      ts.resolveProjectReferencePath(reference),
    );
    projects.set(config, { files: parsed.fileNames, references });
    references.forEach(visit);
  };
  visit(path.join(ROOT, "tsconfig.json"));
  return projects;
}

function importsOutsideReferences(): string[] {
  const projects = loadProjects();
  const packages = new Map<string, string>();
  for (const dir of fs.readdirSync(path.join(ROOT, "packages"))) {
    const manifest = path.join(ROOT, "packages", dir, "package.json");
    if (!fs.existsSync(manifest)) continue;
    const { name } = JSON.parse(fs.readFileSync(manifest, "utf8")) as { name: string };
    packages.set(name, path.join(ROOT, "packages", dir));
  }

  const found = new Set<string>();
  for (const [config, { files }] of projects) {
    const reached = new Set([config]);
    for (const project of reached) projects.get(project)!.references.forEach((r) => reached.add(r));
    for (const file of files) {
      if (!/\.[cm]?tsx?$/.test(file) || /\.d\.[cm]?ts$/.test(file)) continue;
      const { importedFiles } = ts.preProcessFile(fs.readFileSync(file, "utf8"), true, true);
      for (const { fileName } of importedFiles) {
        const [, name, subpath] = /^(@[^/]+\/[^/]+)(?:\/(.+))?$/.exec(fileName) ?? [];
        const dir = packages.get(name);
        if (dir === undefined || config.startsWith(`${dir}/`)) continue;
        if (reached.has(path.join(dir, "tsconfig.json"))) continue;
        const target = path.join(dir, "lib", `${(subpath ?? "index").replace(/\.js$/, "")}.ts`);
        if ([...reached].some((project) => projects.get(project)!.files.includes(target))) continue;
        found.add(`${path.relative(ROOT, config)} imports ${name}`);
      }
    }
  }
  return [...found].sort();
}

describe("the root tsconfig's project references", () => {
  it("reach every workspace package a project imports", () => {
    expect(
      importsOutsideReferences(),
      "tsc --build orders projects by `references`, not by imports, so a cold build can compile " +
        "these before the package they import. Add the package to the project's `references`.",
    ).toEqual([]);
  }, 60_000);
});
