import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadedPackages } from "./loaded-packages.js";

function loadedIn(files: Record<string, string>): string[] {
  const root = mkdtempSync(path.join(tmpdir(), "loaded-packages-"));
  try {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), text);
    }
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root });
    return [...loadedPackages(root)].sort();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe("loadedPackages", () => {
  it("follows what a program includes through the declarations it imports", () => {
    expect(
      loadedIn({
        "examples/app/tsconfig.json": '{ "include": ["app"] }',
        "examples/app/app/post.ts": 'import { Base } from "@blazetrails/activerecord";',
        "examples/app/parity.config.ts": 'import type {} from "@blazetrails/app-parity";',
        "packages/activerecord/dist/base.d.ts": 'export * from "@blazetrails/arel/nodes.js";',
        "packages/arel/types/wasm.d.mts": 'export type A = import("wasm-alias").A;',
        "packages/arel/package.json":
          '{ "dependencies": { "wasm-alias": "workspace:@blazetrails/wasm@*" } }',
        "packages/flipper/dist/index.d.ts": 'export * from "@blazetrails/rack";',
      }),
    ).toEqual(["activerecord", "arel", "wasm"]);
  });

  it("reads a tsconfig.json's types and the examples' templates", () => {
    expect(
      loadedIn({
        "examples/app/tsconfig.json":
          '{ "compilerOptions": { "types": ["@blazetrails/turbo"] }, "files": ["a.ts"] }',
        "examples/app/a.ts": "export {};",
        "examples/app/app/views/a.html.tse": '<% import "@blazetrails/activestorage"; %>',
        "packages/rack/package.json": "{}",
      }),
    ).toEqual(["activestorage", "turbo"]);
  });

  it("reads the guides' checked blocks and the imports the compilers generate", () => {
    const fence = "```";
    expect(
      loadedIn({
        "packages/website/docs/guides/a.md":
          `${fence}ts\nimport "@blazetrails/rack";\n${fence}\n\n` +
          `<!-- typecheck:skip -->\n\n${fence}ts\nimport "@blazetrails/skipped";\n${fence}\n`,
        "packages/trails-tsc/lib/emit.ts": 'emit(`import "@blazetrails/jbuilder";`);',
        "packages/trails-tsc/test/emit.test.ts": 'import "@blazetrails/test-only";',
      }),
    ).toEqual(["jbuilder", "rack"]);
  });

  it("names what the examples import, and not a package only a parity.config.ts does", () => {
    const loaded = loadedPackages();
    for (const name of ["activerecord", "trailties", "devise", "jbuilder"]) {
      expect(loaded).toContain(name);
    }
    expect(loaded).not.toContain("app-parity");
  });
});
