import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LIBS,
  compile,
  entryDeclarations,
  namesNodeGlobal,
  NODE_TYPES_RANGE,
  nodeTypesFault,
  undeclaredImports,
  untypedExports,
  type Manifest,
} from "./consumer-types.js";

let dir: string;

function write(file: string, text: string): string {
  const full = path.join(dir, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, text);
  return full;
}

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "consumer-types-")));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true });
});

describe("entryDeclarations", () => {
  it("answers the files that exports reaches, source included, and no others", () => {
    const main = write("dist/index.d.ts", "export {};");
    const nested = write("dist/a/b.d.ts", "export {};");
    write("lib/internal.d.ts", "export {};");
    const manifest: Manifest = {
      name: "p",
      types: "dist/index.d.ts",
      exports: {
        ".": { types: "./dist/index.d.ts", default: "./dist/index.js" },
        "./*.js": { types: "./dist/*.d.ts", default: "./dist/*.js" },
        "./config": "./lib/config.ts",
      },
    };
    expect(entryDeclarations(dir, manifest)).toEqual([
      nested,
      main,
      path.join(dir, "lib/config.ts"),
    ]);
  });

  it("reads the declaration beside an export written as a plain JS path", () => {
    const main = write("dist/index.d.mts", "export {};");
    const sub = write("dist/sub.d.mts", "export {};");
    const manifest: Manifest = {
      name: "p",
      exports: { ".": "./dist/index.mjs", "./lib/*": "./dist/*", "./untyped": "./dist/raw.js" },
    };
    expect(entryDeclarations(dir, manifest)).toEqual([main, sub]);
    expect(untypedExports(dir, manifest)).toEqual(["./untyped"]);
    write("dist/data/a.js", "");
    manifest.exports = { ".": "./dist/index.mjs", "./data/*": "./dist/data/*.js" };
    expect(untypedExports(dir, manifest)).toEqual(["./data/*"]);
  });

  it("reads every subpath of an exports map with no main entry", () => {
    const a = write("dist/a.d.ts", "export {};");
    const b = write("dist/b.d.ts", "export {};");
    const manifest: Manifest = {
      name: "p",
      exports: { "./a": { types: "./dist/a.d.ts" }, "./b": { types: "./dist/b.d.ts" } },
    };
    expect(entryDeclarations(dir, manifest)).toEqual([a, b]);
  });

  it("leaves out what a null export withholds from an app", () => {
    const main = write("dist/index.d.ts", "export {};");
    write("dist/support/a.d.ts", "export {};");
    write("dist/rspec.d.ts", "export {};");
    const pattern = { types: "./dist/*.d.ts", default: "./dist/*.js" };
    const manifest: Manifest = {
      name: "p",
      exports: {
        ".": { types: "./dist/index.d.ts" },
        "./support/*": null,
        "./rspec": null,
        "./*": pattern,
      },
    };
    expect(entryDeclarations(dir, manifest)).toEqual([main]);
  });
});

describe("undeclaredImports", () => {
  it("reports static, inline and augmented modules the manifest lacks", () => {
    const file = write(
      "dist/index.d.ts",
      `import type { A } from "@scope/static/sub.js";
import { B } from "declared";
import "node:fs";
import "./sibling.js";
export declare const c: typeof import("inline").C;
declare module "augmented" { interface D { a: A; b: B } }
`,
    );
    const manifest: Manifest = { name: "p", peerDependencies: { declared: "*" } };
    expect([...undeclaredImports(dir, manifest, [file]).keys()].sort()).toEqual([
      "@scope/static",
      "@types/node",
      "augmented",
      "inline",
    ]);
  });

  it("follows relative imports from an entry", () => {
    const entry = write("dist/index.d.ts", 'export * from "./inner.js";');
    const inner = write("dist/inner.d.ts", 'export type { U } from "undeclared-pkg";');
    expect([...undeclaredImports(dir, { name: "p" }, [entry])]).toEqual([
      ["undeclared-pkg", inner],
    ]);
  });

  it("reports a relative import that leaves the package", () => {
    write("other/lib/a.ts", "export const a = 1;");
    const entry = write("p/lib/index.ts", 'export { a } from "../../other/lib/a.js";');
    const undeclared = undeclaredImports(path.join(dir, "p"), { name: "p" }, [entry]);
    expect([...undeclared.keys()]).toEqual(["../../other/lib/a.js"]);
  });

  it("reports a declared module whose types come from an undeclared @types package", () => {
    write("node_modules/@types/plain/package.json", '{"name":"@types/plain","version":"1.0.0"}');
    write("node_modules/@types/plain/index.d.ts", "export interface P {}");
    const file = write("dist/index.d.ts", 'export type { P } from "plain";');
    const manifest: Manifest = { name: "p", dependencies: { plain: "1" } };
    expect([...undeclaredImports(dir, manifest, [file]).keys()]).toEqual(["@types/plain"]);
    manifest.dependencies!["@types/plain"] = "1";
    expect(undeclaredImports(dir, manifest, [file]).size).toBe(0);
  });
});

describe("@types/node", () => {
  it("is needed by a file that names a global only Node declares", () => {
    expect(namesNodeGlobal("a.d.ts", "export declare const b: Buffer | URL;")).toBe(true);
    expect(namesNodeGlobal("a.d.ts", "export declare function f(e: NodeJS.Signals): void;")).toBe(
      true,
    );
    expect(namesNodeGlobal("a.d.ts", "export declare const e: typeof process.env;")).toBe(true);
    expect(namesNodeGlobal("a.d.ts", '/// <reference types="node" />')).toBe(true);
  });

  it("is not needed for a name the file declares, a member or a standard global", () => {
    expect(
      namesNodeGlobal("a.d.ts", 'import type { Buffer } from "x"; export type B = Buffer;'),
    ).toBe(false);
    expect(
      namesNodeGlobal("a.d.ts", "export interface A { process: URL; module: Uint8Array }"),
    ).toBe(false);
  });

  it("is an optional peer of the packages that need it, and of no other", () => {
    const optional = { "@types/node": { optional: true } };
    const manifest = (range?: string, peerDependenciesMeta = {}): Manifest => ({
      name: "p",
      peerDependencies: range === undefined ? {} : { "@types/node": range },
      peerDependenciesMeta,
    });
    expect(nodeTypesFault(manifest(), undefined)).toBeNull();
    expect(nodeTypesFault(manifest(NODE_TYPES_RANGE, optional), "a.d.ts")).toBeNull();
    expect(nodeTypesFault(manifest(NODE_TYPES_RANGE, optional), undefined)).toContain(
      "none of its types need",
    );
    for (const wrong of [manifest(), manifest(NODE_TYPES_RANGE), manifest("*", optional)]) {
      expect(nodeTypesFault(wrong, "a.d.ts")).toContain("optional peer");
    }
  });
});

describe("compile", () => {
  it("reports an error inside a declaration file, which skipLibCheck hides", async () => {
    const good = write("good.d.ts", "export declare const n: number;");
    const bad = write(
      "bad.d.ts",
      `export declare class A { m(): number }
export declare class B extends A { m(): string }
`,
    );
    const lib = LIBS["generated app"];
    const [clean, broken] = await Promise.all([compile([good], lib), compile([good, bad], lib)]);
    expect(clean).toBe("");
    expect(broken).toContain("TS2416");
  }, 60_000);
});
