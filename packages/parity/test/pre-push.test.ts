import { describe, expect, it } from "vitest";
import { comparedPackages, pushedCommits, unmeasured } from "../lib/pre-push.js";

const SHA = "a".repeat(40);
const ZERO = "0".repeat(40);

describe("pushedCommits", () => {
  it("keeps branch pushes, once each, and drops deletions and tags", () => {
    expect(
      pushedCommits(
        [
          `refs/heads/a ${SHA} refs/heads/a ${ZERO}`,
          `HEAD ${SHA} refs/heads/b ${ZERO}`,
          `(delete) ${ZERO} refs/heads/c ${SHA}`,
          `refs/tags/v1 ${"b".repeat(40)} refs/tags/v1 ${ZERO}`,
          "",
        ].join("\n"),
      ),
    ).toEqual([SHA]);
  });
});

describe("comparedPackages", () => {
  it("reads only lib and test of a package", () => {
    expect(
      comparedPackages([
        "packages/thor/lib/thor.ts",
        "packages/rake/test/a.test.ts",
        "packages/rack/README.md",
        "scripts/a.ts",
      ]),
    ).toEqual(["rake", "thor"]);
  });
});

describe("unmeasured", () => {
  const trees: Record<string, Record<string, string>> = {
    [SHA]: { "packages/thor/lib": "1", "packages/rake/lib": "2" },
    measured: { "packages/thor/lib": "1", "packages/rake/lib": "old" },
  };
  const objectAt = (tree: string, file: string): string => trees[tree][file] ?? "";

  it("names every package when parity:changed never ran", () => {
    expect(unmeasured(["rake", "thor"], null, SHA, objectAt)).toEqual(["rake", "thor"]);
  });

  it("names a package edited since the run, and not one it measured as pushed", () => {
    const result = { tree: "measured", failed: [] };
    expect(unmeasured(["rake", "thor"], result, SHA, objectAt)).toEqual(["rake"]);
  });
});
