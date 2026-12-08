import * as fs from "fs";
import { describe, expect, it } from "vitest";

import {
  API_FRAMEWORKS,
  apiIndexMarkdown,
  apiPackageDirs,
  apiSidebar,
} from "../src/lib/api-frameworks";
import { publishedPackages } from "../src/lib/parity";
import typedocConfig from "../typedoc.config.mjs";

const workspaceDeps = (dir: string): string[] => {
  const pkg = JSON.parse(fs.readFileSync(`../${dir}/package.json`, "utf8"));
  return Object.keys(pkg.dependencies ?? {})
    .filter((name) => name.startsWith("@blazetrails/"))
    .map((name) => name.slice("@blazetrails/".length));
};

const closure = (dir: string, seen = new Set<string>()): Set<string> => {
  for (const dep of workspaceDeps(dir)) {
    if (seen.has(dep)) continue;
    seen.add(dep);
    closure(dep, seen);
  }
  return seen;
};

describe("API reference frameworks", () => {
  const listed = apiPackageDirs();
  const metas = API_FRAMEWORKS.flatMap((f) => (f.meta === undefined ? [] : [f.meta]));

  it("lists every published package exactly once", async () => {
    const published = (await publishedPackages()).map((p) => p.dir);
    expect([...listed, ...metas].sort()).toEqual(published);
  });

  it("documents every listed package", () => {
    expect(typedocConfig.entryPoints).toEqual(listed.map((dir) => `../${dir}`));
    const entry = (dir: string) =>
      fs.existsSync(`../${dir}/typedoc.json`) || fs.existsSync(`../${dir}/lib/index.ts`);
    expect(listed.filter((dir) => !entry(dir))).toEqual([]);
  });

  it("lists beneath a package only what that package depends on", () => {
    const strays = API_FRAMEWORKS.flatMap((f) =>
      f.packages.flatMap((p) => {
        const deps = closure(p.dir);
        return (p.includes ?? []).filter((dir) => !deps.has(dir)).map((dir) => `${p.dir}/${dir}`);
      }),
    );
    expect(strays).toEqual([]);
  });

  it("stands a meta package for a framework only where it has no API of its own", () => {
    expect(metas.filter((dir) => fs.existsSync(`../${dir}/lib`))).toEqual([]);
  });

  it("links every listed package from the sidebar", () => {
    const links: string[] = [];
    const walk = (items: { link?: string; items?: unknown[] }[]) => {
      for (const item of items) {
        if (item.link?.startsWith("/api/")) links.push(item.link);
        if (item.items) walk(item.items as { link?: string }[]);
      }
    };
    walk(apiSidebar());
    expect(links).toEqual(listed.map((dir) => `/api/@blazetrails/${dir}/README`));
  });

  it("indexes a package's included dependencies beneath it", () => {
    const markdown = apiIndexMarkdown(new Map([["devise", "Authentication"]]), [
      { text: "Devise", packages: [{ dir: "devise", includes: ["warden"] }] },
    ]);
    expect(markdown.split("\n")).toEqual([
      "# API Reference",
      "",
      "## Devise",
      "",
      "- [@blazetrails/devise](@blazetrails/devise/README.md): Authentication",
      "  - [@blazetrails/warden](@blazetrails/warden/README.md)",
      "",
    ]);
  });
});
