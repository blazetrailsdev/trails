import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "../vitest.config.js";

interface AliasEntry {
  find: string | RegExp;
  replacement: string;
}

const SLASH_ALIAS = /^(@blazetrails\/[^/]+)\/$/;

function rootFile(lib: string): string {
  const manifest = JSON.parse(readFileSync(path.join(lib, "../package.json"), "utf8")) as {
    main?: string;
    exports?: { "."?: string | { default: string } };
  };
  const root = manifest.exports?.["."] ?? manifest.main;
  const built = typeof root === "object" ? root.default : root;
  if (built === undefined) throw new Error(`${lib} has no root export`);
  return path.join(lib, path.relative("dist", built).replace(/\.js$/, ".ts"));
}

function shadowedRoots(entries: AliasEntry[]): string[] {
  return entries.flatMap(({ find, replacement }, index) => {
    const root = typeof find === "string" ? SLASH_ALIAS.exec(find)?.[1] : undefined;
    if (root === undefined) return [];
    const file = rootFile(replacement);
    const exact = entries
      .slice(0, index)
      .find(
        (e): e is AliasEntry & { find: RegExp } => e.find instanceof RegExp && e.find.test(root),
      );
    const resolved = exact?.replacement ?? path.join(replacement, "index.ts");
    return resolved === file && existsSync(file) ? [] : [root];
  });
}

describe("vitest.config.ts package aliases", () => {
  const entries = config.resolve!.alias as AliasEntry[];

  it("gives an exact entry to every package root its trailing-slash alias shadows", () => {
    expect(entries.some(({ find }) => typeof find === "string" && SLASH_ALIAS.test(find))).toBe(
      true,
    );
    expect(shadowedRoots(entries)).toEqual([]);
  });

  it("reports a root whose only entry is a string", () => {
    const lib = path.resolve(import.meta.dirname, "../packages/hashie/lib");
    const slash = { find: "@blazetrails/hashie/", replacement: `${lib}/` };
    const file = path.join(lib, "hashie.ts");
    expect(shadowedRoots([slash, { find: "@blazetrails/hashie", replacement: file }])).toEqual([
      "@blazetrails/hashie",
    ]);
    const exact = /^@blazetrails\/hashie$/;
    expect(shadowedRoots([{ find: exact, replacement: file }, slash])).toEqual([]);
    expect(
      shadowedRoots([{ find: exact, replacement: path.join(lib, "index.ts") }, slash]),
    ).toEqual(["@blazetrails/hashie"]);
  });
});
