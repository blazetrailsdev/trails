#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages");
const CI_YML = path.resolve(PACKAGES, "../.github/workflows/ci.yml");
const FIELDS = ["dependencies", "peerDependencies", "devDependencies"];
const SCOPE = "@blazetrails/";

export function reverseEdges(packagesDir = PACKAGES) {
  const dependents = new Map();
  for (const dir of readdirSync(packagesDir)) {
    const manifest = path.join(packagesDir, dir, "package.json");
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    for (const field of FIELDS) {
      for (const dep of Object.keys(pkg[field] ?? {})) {
        if (!dep.startsWith(SCOPE)) continue;
        const name = dep.slice(SCOPE.length);
        if (!dependents.has(name)) dependents.set(name, new Set());
        dependents.get(name).add(dir);
      }
    }
  }
  return dependents;
}

/**
 * The packages the `unit-tests` job's un-narrowed step runs, read from ci.yml,
 * so a package added there is also selected on the pull requests that affect it.
 */
export function unitPackages(yml = readFileSync(CI_YML, "utf8")) {
  const job = yml.split(/^ {2}unit-tests:\n/m)[1]?.split(/^ {2}[\w-]+:\n/m)[0] ?? "";
  const dirs = [...job.matchAll(/^ {10}((?:packages|examples)\/\S+)$/gm)].map((m) => m[1]);
  if (dirs.length === 0) throw new Error("ci.yml's unit-tests job lists no package");
  return dirs;
}

export function affectedPackages(files, dependents = reverseEdges()) {
  const seen = new Set();
  const queue = [];
  for (const file of files) {
    const name = file.match(/^packages\/([^/]+)\//)?.[1];
    if (name !== undefined) queue.push(name);
  }
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...(dependents.get(name) ?? []));
  }
  return [...seen].sort().map((name) => `packages/${name}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ?? "";
  const files = (arg === "-" ? readFileSync(0, "utf8") : arg).split("\n").filter(Boolean);
  for (const dir of affectedPackages(files)) console.log(dir);
}
