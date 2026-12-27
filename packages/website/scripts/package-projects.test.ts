import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";
import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import { packageProjects } from "./package-projects.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

const triggersPages = (() => {
  const { on } = parse(read(".github/workflows/pages.yml")) as {
    on: { push: { paths: string[] } };
  };
  const patterns = on.push.paths.map((pattern) => {
    const source = pattern
      .replace(/^!/, "")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*|\*/g, (star) => (star === "**" ? ".*" : "[^/]*"));
    return { includes: !pattern.startsWith("!"), regexp: new RegExp(`^${source}$`) };
  });
  return (file: string) => patterns.findLast(({ regexp }) => regexp.test(file))?.includes ?? false;
})();

function compiledFiles(projects: string[]): string[] {
  const files = new Set<string>();
  const visit = (project: string) => {
    const config = project.endsWith(".json") ? project : path.join(project, "tsconfig.json");
    if (files.has(config)) return;
    files.add(config);
    const source = ts.readJsonConfigFile(config, ts.sys.readFile);
    const parsed = ts.parseJsonSourceFileConfigFileContent(
      source,
      ts.sys,
      path.dirname(config),
      undefined,
      config,
    );
    expect(parsed.fileNames, config).not.toEqual([]);
    for (const file of [...parsed.fileNames, ...(source.extendedSourceFiles ?? [])]) {
      files.add(file);
    }
    for (const reference of parsed.projectReferences ?? []) visit(reference.path);
  };
  for (const project of projects) visit(path.join(ROOT, project));
  return [...files]
    .map((file) => path.relative(ROOT, file))
    .filter((file) => !file.split("/").includes("node_modules"));
}

describe("the site build's inputs", () => {
  it("are all in the Pages workflow's paths", () => {
    const files = compiledFiles(packageProjects());
    expect(files).toContain("packages/activerecord/lib/base.ts");
    expect(files).toContain("tsconfig.json");
    expect(files.filter((file) => !triggersPages(file))).toEqual([]);
  }, 30_000);

  it("include what the build runs or reads outside those projects", () => {
    const { scripts } = JSON.parse(read("packages/tzinfo/package.json")) as {
      scripts: Record<string, string>;
    };
    const generators = scripts["build:data"].match(/\bscripts\/[\w-]+\.ts/g) ?? [];
    expect(generators).not.toEqual([]);
    const inputs = [
      ...generators,
      "vendor/sources.ts",
      "packages/parity/lib/vendor-fetch.ts",
      "packages/parity/lib/package-summary.ts",
      "packages/parity/typedoc.json",
      "packages/browser-runtime/vite.ts",
      "packages/libxml2-wasm/wasm/libxml2raw.mjs",
      "packages/turbo/app/views/layouts/turbo_rails/frame.html.tse",
      "pnpm-lock.yaml",
    ];
    expect(inputs.filter((file) => !fs.existsSync(path.join(ROOT, file)))).toEqual([]);
    expect(inputs.filter((file) => !triggersPages(file))).toEqual([]);
  });

  it("include the example apps the site bundles", () => {
    const examples = [
      "packages/website/playground/src/host/templates.ts",
      "packages/website/src/routes/+page.server.ts",
    ].flatMap((file) => read(file).match(/\bexamples\/[\w-]+/g) ?? []);
    expect(new Set(examples).size).toBeGreaterThan(1);
    expect([...new Set(examples)].filter((dir) => !triggersPages(`${dir}/config.ts`))).toEqual([]);
  });

  it("are compiled from the package projects only", () => {
    const { scripts } = JSON.parse(read("packages/website/package.json")) as {
      scripts: Record<string, string>;
    };
    const builds = Object.values(scripts).flatMap(
      (script) => script.match(/tsc --build [^&]*/g) ?? [],
    );
    expect(builds.length).toBeGreaterThan(0);
    for (const build of builds) {
      expect(build.trim()).toBe("tsc --build $(node scripts/package-projects.mjs)");
    }
  });
});
