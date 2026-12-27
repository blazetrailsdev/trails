import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LINT_ALL_SHARDS, lintShardPaths } from "./lint-shard-paths.mjs";

const packageDirs = (root) =>
  readdirSync(path.join(root, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`);

describe("lint-shard-paths", () => {
  it("lints each package on one shard, and the rest of the tree on `rest`", () => {
    const shards = lintShardPaths();
    expect([...shards.keys()]).toEqual(LINT_ALL_SHARDS);
    const spread = [...shards].filter(([name]) => name !== "rest").flatMap(([, paths]) => paths);
    expect(spread.toSorted()).toEqual([...packageDirs("."), "scripts"].toSorted());
    expect(shards.get("rest")).toEqual([
      ...[".", "--ignore-pattern", "packages/**"],
      ...["--ignore-pattern", "scripts/**"],
    ]);
  });

  it("gives packages added later to more than one shard", () => {
    const root = mkdtempSync(path.join(tmpdir(), "lint-shards-"));
    try {
      const add = (name, bytes) => {
        mkdirSync(path.join(root, "packages", name), { recursive: true });
        writeFileSync(path.join(root, "packages", name, "a.ts"), "x".repeat(bytes));
      };
      for (let i = 0; i < 9; i++) add(`old-${i}`, 1000 + i);
      const added = Array.from({ length: 9 }, (_, i) => `new-${i}`);
      for (const name of added) add(name, 10);
      execFileSync("git", ["init", "-q"], { cwd: root });
      execFileSync("git", ["add", "."], { cwd: root });
      const holding = [...lintShardPaths(root)].filter(([, paths]) =>
        paths.some((p) => p.startsWith("packages/new-")),
      );
      expect(holding.length).toBeGreaterThan(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
