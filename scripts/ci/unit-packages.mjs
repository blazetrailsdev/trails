#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOTS = ["packages", "examples/chat/packages"];
const CI_YML = path.join(ROOT, ".github/workflows/ci.yml");
const FIELDS = ["dependencies", "peerDependencies", "devDependencies"];
const SCOPE = "@blazetrails/";

export function reverseEdges(root = ROOT) {
  const dependents = new Map();
  const dirs = ROOTS.filter((parent) => existsSync(path.join(root, parent))).flatMap((parent) =>
    readdirSync(path.join(root, parent)).map((name) => `${parent}/${name}`),
  );
  for (const dir of dirs) {
    const manifest = path.join(root, dir, "package.json");
    if (!existsSync(manifest)) continue;
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    for (const field of FIELDS) {
      for (const dep of Object.keys(pkg[field] ?? {})) {
        if (!dep.startsWith(SCOPE)) continue;
        const name = `packages/${dep.slice(SCOPE.length)}`;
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
    const name = file.match(/^packages\/[^/]+(?=\/)/)?.[0];
    if (name !== undefined) queue.push(name);
  }
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    queue.push(...(dependents.get(name) ?? []));
  }
  return [...seen].sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] ?? "";
  const files = (arg === "-" ? readFileSync(0, "utf8") : arg).split("\n").filter(Boolean);
  for (const dir of affectedPackages(files)) console.log(dir);
}
