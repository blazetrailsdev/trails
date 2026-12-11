#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Slice `index` (1-based) of `count`: a contiguous run of the file's tests, in file order. */
export function slice(names, index, count) {
  const size = Math.ceil(names.length / count);
  return names.slice((index - 1) * size, index * size);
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
  const all = list(file);
  if (all.length === 0) {
    console.error(`${file} has no tests`);
    process.exit(1);
  }
  const names = slice(all, index, count);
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

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
