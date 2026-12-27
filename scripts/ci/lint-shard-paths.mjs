#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SPREAD = Array.from({ length: 9 }, (_, i) => `packages-${i + 1}`);
/**
 * ESLint keeps every TypeScript project it opens until it exits, so a package
 * costs heap for its project as well as for its own source.
 */
const PROJECT_WEIGHT = 1_000_000;

export const LINT_ALL_SHARDS = [...SPREAD, "rest"];

function weights(root) {
  const weights = new Map([["scripts", PROJECT_WEIGHT]]);
  for (const entry of readdirSync(path.join(root, "packages"), { withFileTypes: true })) {
    if (entry.isDirectory()) weights.set(`packages/${entry.name}`, PROJECT_WEIGHT);
  }
  const tracked = execFileSync("git", ["ls-files", "-z", ...weights.keys()], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  for (const file of tracked.split("\0")) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const dir = file.startsWith("scripts/") ? "scripts" : file.split("/", 2).join("/");
    const size = statSync(path.join(root, file), { throwIfNoEntry: false })?.size ?? 0;
    weights.set(dir, weights.get(dir) + size);
  }
  return weights;
}

/** Heaviest first, each path to the lightest shard so far; `rest` lints what is outside them. */
export function lintShardPaths(root = ROOT) {
  const shards = SPREAD.map((name) => ({ name, weight: 0, paths: [] }));
  const heaviestFirst = [...weights(root)].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  for (const [dir, weight] of heaviestFirst) {
    const shard = shards.reduce((least, s) => (s.weight < least.weight ? s : least));
    shard.weight += weight;
    shard.paths.push(dir);
  }
  return new Map([
    ...shards.map(({ name, paths }) => [name, paths.sort()]),
    ["rest", [".", "--ignore-pattern", "packages/**", "--ignore-pattern", "scripts/**"]],
  ]);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const paths = lintShardPaths().get(process.argv[2]);
  if (paths === undefined) {
    console.error(`usage: lint-shard-paths.mjs <${LINT_ALL_SHARDS.join("|")}>`);
    process.exit(1);
  }
  console.log(paths.join("\n"));
}
