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

describe("unmeasured", () => {
  const trees: Record<string, Record<string, string>> = {
    [SHA]: { "packages/thor/lib": "1", "packages/rake/lib": "2" },
  };
  const objects = (tree: string, files: string[]) =>
    Object.fromEntries(files.map((f) => [f, trees[tree][f] ?? ""]));
  const units = { rake: ["rake"], thor: ["thor"] };
  const entry = (lib: string, passed = true) => ({ dirs: [], inputs: { [lib]: "" }, passed });

  it("names every package when parity:changed never ran", () => {
    expect(unmeasured(["rake", "thor"], units, { units: {}, failed: [] }, SHA, objects)).toEqual([
      "rake",
      "thor",
    ]);
  });

  it("names a package edited since the run, and not one it passed as pushed", () => {
    const result = {
      failed: [],
      units: {
        thor: { dirs: [], inputs: { "packages/thor/lib": "1" }, passed: true },
        rake: { dirs: [], inputs: { "packages/rake/lib": "old" }, passed: true },
      },
    };
    expect(unmeasured(["rake", "thor"], units, result, SHA, objects)).toEqual(["rake"]);
  });

  it("names a package whose run failed on the pushed inputs", () => {
    const result = {
      failed: [],
      units: { thor: { dirs: [], inputs: { "packages/thor/lib": "1" }, passed: false } },
    };
    expect(unmeasured(["thor"], units, result, SHA, objects)).toEqual(["thor"]);
  });

  it("names a gated directory that maps to no unit", () => {
    expect(unmeasured(["website"], units, { units: {}, failed: [] }, SHA, objects)).toEqual([
      "website",
    ]);
  });

  it("names a directory unless every unit in it passed", () => {
    const result = { failed: [], units: { actiondispatch: entry("a") } };
    const byDir = { actionpack: ["actiondispatch", "actioncontroller"] };
    expect(unmeasured(["actionpack"], byDir, result, SHA, objects)).toEqual(["actionpack"]);
  });
});

describe("comparedPackages", () => {
  const enrolled = new Set(["actiondispatch", "loofah", "stimulus-rails", "turbo-rails", "thor"]);

  it("names the directory of each changed unit, whatever name it is compared under", () => {
    expect(
      comparedPackages(
        [
          "packages/actionpack/lib/action-dispatch/journey.ts",
          "packages/html-sanitizer/lib/loofah/scrubber.ts",
          "packages/stimulus/lib/engine.ts",
          "packages/turbo/test/engine.test.ts",
          "packages/thor/lib/thor.ts",
        ],
        enrolled,
      ),
    ).toEqual(["actionpack", "html-sanitizer", "stimulus", "thor", "turbo"]);
  });

  it("leaves out a directory no unit compares, and a file outside lib and test", () => {
    const files = ["packages/website/lib/a.ts", "packages/thor/package.json"];
    expect(comparedPackages(files, enrolled)).toEqual([]);
  });
});
