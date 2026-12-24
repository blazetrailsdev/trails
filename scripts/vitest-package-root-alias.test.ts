import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "../vitest.config.js";

/**
 * Vite drops the trailing slash of a `"@blazetrails/<pkg>/"` string alias, so it
 * also matches the bare root import and wins over a string root entry. The root
 * then resolves to the `lib` directory, which is a file only through
 * `lib/index.ts`. Any other root file needs an exact regex entry.
 */
interface AliasEntry {
  find: string | RegExp;
  replacement: string;
}

const SLASH_ALIAS = /^(@blazetrails\/[^/]+)\/$/;

function shadowedRoots(entries: AliasEntry[]): string[] {
  return entries.flatMap(({ find, replacement }, index) => {
    const root = typeof find === "string" ? SLASH_ALIAS.exec(find)?.[1] : undefined;
    if (root === undefined || existsSync(path.join(replacement, "index.ts"))) return [];
    const exact = entries
      .slice(0, index)
      .some((e) => e.find instanceof RegExp && e.find.test(root) && existsSync(e.replacement));
    return exact ? [] : [root];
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
    expect(shadowedRoots([{ find: /^@blazetrails\/hashie$/, replacement: file }, slash])).toEqual(
      [],
    );
  });
});
