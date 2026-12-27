#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "../vendor/sources.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REGISTRY = "packages/app-parity/lib/gem-registry.json";
const RAILS = "rails";
const INTERPRETER = "ruby";

function gemOf(source, pkg) {
  return pkg.gem ?? /^([\w-]+)\/lib\//.exec(pkg.libPath)?.[1] ?? source.name;
}

function versionOf(ref, gem) {
  if (/^[0-9a-f]{40}$/.test(ref)) return null;
  const [, prefix, version] = /^(?:(.+?)(?:[@-]|\/v)|v?)(\d+(?:\.\d+)*)$/.exec(ref) ?? [];
  return version === undefined || (prefix !== undefined && prefix !== gem) ? null : version;
}

async function manifests() {
  const found = [];
  const examples = (await readdir(path.join(ROOT, "examples"))).sort();
  for (const parent of ["packages", ...examples.map((e) => `examples/${e}/packages`)]) {
    for (const name of (await readdir(path.join(ROOT, parent)).catch(() => [])).sort()) {
      const dir = `${parent}/${name}`;
      const text = await readFile(path.join(ROOT, dir, "package.json"), "utf8").catch(() => null);
      if (text !== null) found.push({ dir, ...JSON.parse(text) });
    }
  }
  return found;
}

function serialize(registry) {
  const rows = Object.keys(registry)
    .sort()
    .map((gem) => {
      const text = JSON.stringify(registry[gem], null, 2);
      const line = `  ${JSON.stringify(gem)}: ${text.replace(/\n\s*/g, " ")}`;
      return line.length < 100 ? line : `  ${JSON.stringify(gem)}: ${text.replace(/\n/g, "\n  ")}`;
    });
  return `{\n${rows.join(",\n")}\n}\n`;
}

export async function gemRegistry() {
  const registry = {};
  const add = (gem, manifest, source, ref) => {
    if (registry[gem] !== undefined && path.basename(manifest.dir) !== gem) return;
    registry[gem] = {
      package: manifest.name,
      version: versionOf(ref, gem),
      ...(source === RAILS && { framework: true }),
      ...(manifest.private && { unpublished: manifest.dir }),
    };
  };
  for (const manifest of await manifests()) {
    const short = path.basename(manifest.dir);
    if (manifest.dir === "packages/trails") {
      add(RAILS, manifest, RAILS, SOURCES.find((s) => s.name === RAILS).origin.ref);
    }
    for (const { source: name, ref } of manifest.mirrors ?? []) {
      if (name === INTERPRETER) continue;
      const source = SOURCES.find((s) => s.name === name);
      if (source === undefined) throw new Error(`${manifest.dir} mirrors ${name}, not in SOURCES`);
      const gems = new Set(source.packages.map((p) => gemOf(source, p)));
      const own = source.packages.find((p) => (p.portedBy ?? p.name) === short);
      if (gems.size > 1 && own === undefined && !gems.has(short)) {
        throw new Error(`${manifest.dir}: which gem of ${name} does it port?`);
      }
      add(gems.size === 1 ? [...gems][0] : own ? gemOf(source, own) : short, manifest, name, ref);
    }
    // A source no gate scores has no `packages`, so its port has no `mirrors`
    // row: the package exports it at the source's name instead.
    for (const { name, origin, packages } of SOURCES) {
      if (packages.length > 0 || !Object.hasOwn(manifest.exports ?? {}, `./${name}`)) continue;
      add(/([^/]+)\.git$/.exec(origin.url)[1], manifest, name, origin.ref);
    }
  }
  return serialize(registry);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await gemRegistry();
  if (!process.argv.includes("--check")) await writeFile(path.join(ROOT, REGISTRY), text);
  else if (
    execFileSync("git", ["show", `HEAD:${REGISTRY}`], { cwd: ROOT, encoding: "utf8" }) !== text
  ) {
    console.error(
      `the committed ${REGISTRY} is stale; run pnpm -C packages/app-parity build and commit it`,
    );
    process.exitCode = 1;
  }
}
