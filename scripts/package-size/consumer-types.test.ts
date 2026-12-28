import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  LIBS,
  compile,
  entryDeclarations,
  undeclaredImports,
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
  it("answers the files that exports reaches, and no others", () => {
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
    expect(entryDeclarations(dir, manifest)).toEqual([nested, main]);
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
    expect([...undeclaredImports(manifest, [file]).keys()].sort()).toEqual([
      "@scope/static",
      "augmented",
      "inline",
    ]);
  });

  it("reports a declared module whose types come from an undeclared @types package", () => {
    write("node_modules/@types/plain/package.json", '{"name":"@types/plain","version":"1.0.0"}');
    write("node_modules/@types/plain/index.d.ts", "export interface P {}");
    const file = write("dist/index.d.ts", 'export type { P } from "plain";');
    const manifest: Manifest = { name: "p", dependencies: { plain: "1" } };
    expect([...undeclaredImports(manifest, [file]).keys()]).toEqual(["@types/plain"]);
    manifest.dependencies!["@types/plain"] = "1";
    expect(undeclaredImports(manifest, [file]).size).toBe(0);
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
