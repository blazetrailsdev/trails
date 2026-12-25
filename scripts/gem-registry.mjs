#!/usr/bin/env node
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SOURCES } from "../vendor/sources.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = path.join(ROOT, "packages/app-parity/lib/gem-registry.json");

/** `rails` is the gem that only depends on the others, and so is its package. */
const RAILS = "rails";
const META_PACKAGE = "packages/trails";

/** The interpreter, which no lockfile names as a gem. */
const INTERPRETER = "ruby";

/**
 * The gem a vendored package is released as: the `gem` it names, else the
 * directory that holds it in a repository of several gems
 * (`railties/lib/rails`), else the source itself.
 */
function gemOf(source, pkg) {
  return pkg.gem ?? /^([\w-]+)\/lib\//.exec(pkg.libPath)?.[1] ?? source.name;
}

/** `v8.1.4.1`, `addressable-2.10.0` and `vite_ruby@3.11.1` hold a version; a commit does not. */
function versionOf(ref, gem) {
  if (/^[0-9a-f]{40}$/.test(ref)) return null;
  const [, prefix, version] = /^(?:(.+)[@-]|v?)(\d+(?:\.\d+)*)$/.exec(ref) ?? [];
  return version === undefined || (prefix !== undefined && prefix !== gem) ? null : version;
}

async function manifests() {
  const found = [];
  const examples = (await readdir(path.join(ROOT, "examples"))).map(
    (e) => `examples/${e}/packages`,
  );
  for (const parent of ["packages", ...examples.sort()]) {
    for (const name of (await readdir(path.join(ROOT, parent)).catch(() => [])).sort()) {
      const dir = `${parent}/${name}`;
      const text = await readFile(path.join(ROOT, dir, "package.json"), "utf8").catch(() => null);
      if (text !== null) found.push({ dir, ...JSON.parse(text) });
    }
  }
  return found;
}

/** One line per gem, split only where Prettier would split it. */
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
    const short = path.basename(manifest.dir);
    if (registry[gem] !== undefined && short !== gem) return;
    registry[gem] = {
      package: manifest.name,
      version: versionOf(ref, gem),
      ...(source === RAILS && { framework: true }),
      ...(manifest.private && { unpublished: manifest.dir }),
    };
  };
  for (const manifest of await manifests()) {
    const short = path.basename(manifest.dir);
    if (manifest.dir === META_PACKAGE) {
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
  }
  return serialize(registry);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = await gemRegistry();
  if (!process.argv.includes("--check")) await writeFile(OUTPUT, text);
  else if ((await readFile(OUTPUT, "utf8")) !== text) {
    console.error("lib/gem-registry.json is stale; run pnpm -C packages/app-parity build");
    process.exitCode = 1;
  }
}
