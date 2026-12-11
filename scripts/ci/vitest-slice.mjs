#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Slice `index` (1-based) of `count`, dealt round-robin. */
export function slice(names, index, count) {
  return names.filter((_, i) => i % count === index - 1);
}

/** An anchored `-t` pattern matching exactly `names`, as `vitest list` reports them. */
export function pattern(names) {
  const escaped = names.map((name) =>
    name
      .split(" > ")
      .join(" ")
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  return `^(?:${escaped.join("|")})$`;
}

function list(file) {
  const dir = mkdtempSync(join(tmpdir(), "vitest-slice-"));
  try {
    const out = join(dir, "list.json");
    const listed = spawnSync("pnpm", ["exec", "vitest", "list", file, `--json=${out}`], {
      stdio: "inherit",
    });
    if (listed.status !== 0) process.exit(listed.status ?? 1);
    return JSON.parse(readFileSync(out, "utf8")).map((test) => test.name);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main([spec, file]) {
  const match = /^(\d+)\/(\d+)$/.exec(spec ?? "");
  if (!match || !file) {
    console.error("usage: vitest-slice.mjs <k>/<n> <file>");
    process.exit(2);
  }
  const [index, count] = [Number(match[1]), Number(match[2])];
  const names = slice(list(file), index, count);
  if (names.length === 0) {
    console.log(`slice ${spec} of ${file} is empty`);
    return;
  }
  console.log(`slice ${spec} of ${file}: ${names.length} tests`);
  const run = spawnSync("pnpm", ["exec", "vitest", "run", file, "-t", pattern(names)], {
    stdio: "inherit",
  });
  process.exit(run.status ?? 1);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2));
