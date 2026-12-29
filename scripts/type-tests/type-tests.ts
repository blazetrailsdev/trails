import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** The directory of `dx-tests` whose files declare models, and so compile under `trails-tsc`. */
export const VIRTUALIZED = "virtualized";

/** Published packages with no gem API that an app calls. */
export const TOOLING: ReadonlySet<string> = new Set([
  "app-parity",
  "libxml2-wasm",
  "parity",
  "trails",
  "trails-tsc",
  "tsc-core",
]);

/** The directory names under `packages/` that npm gets. */
export function publishedPackages(root = REPO_ROOT): string[] {
  const packages = path.join(root, "packages");
  return fs
    .readdirSync(packages)
    .filter((name) => {
      const manifest = path.join(packages, name, "package.json");
      if (!fs.existsSync(manifest)) return false;
      return !(JSON.parse(fs.readFileSync(manifest, "utf8")) as { private?: boolean }).private;
    })
    .sort();
}

/** The packages with a `dx-tests/**\/*.test-d.ts`. */
export function packagesWithTypeTests(root = REPO_ROOT): string[] {
  const files = fs.globSync("packages/*/dx-tests/**/*.test-d.ts", { cwd: root });
  return [...new Set(files.map((file) => file.split(path.sep)[1]))].sort();
}

const IMPORT = /(?:\bfrom|\bimport|\bimport\(|\brequire\()\s*["'](\.[^"']*)["']/g;

/**
 * Each relative import of a type test that leaves its `dx-tests`, as
 * `<file>: <specifier>`. A test reads the declarations a package ships, by the
 * package's name; the source it was built from can compile where they do not.
 */
export function importsOutsideTypeTests(root = REPO_ROOT): string[] {
  return fs
    .globSync("packages/*/dx-tests/**/*.ts", { cwd: root })
    .sort()
    .flatMap((file) => {
      const home = file.split(path.sep).slice(0, 3).join(path.sep);
      const text = fs.readFileSync(path.join(root, file), "utf8");
      return [...text.matchAll(IMPORT)]
        .map(([, specifier]) => specifier)
        .filter((specifier) =>
          path.relative(home, path.join(path.dirname(file), specifier)).startsWith(".."),
        )
        .map((specifier) => `${file}: ${specifier}`);
    });
}

export function assertNoImportsOutsideTypeTests(root = REPO_ROOT): void {
  const outside = importsOutsideTypeTests(root);
  if (outside.length === 0) return;
  throw new Error(
    `a type test imports the package by name, not its source:\n${outside.join("\n")}`,
  );
}

/** What is wrong with `pending`, the published packages allowed to have no type test. */
export function pendingFaults(
  pending: readonly string[],
  published: readonly string[],
  tested: readonly string[],
): string[] {
  const faults = published
    .filter((name) => !TOOLING.has(name) && !pending.includes(name) && !tested.includes(name))
    .map((name) => `${name} has no type test: add packages/${name}/dx-tests/<name>.test-d.ts`);
  for (const name of pending) {
    if (!published.includes(name) || TOOLING.has(name)) {
      faults.push(`${name} is listed and is not a published package that needs a type test`);
    } else if (tested.includes(name)) {
      faults.push(`${name} has a type test: take it off the list`);
    }
  }
  if (pending.join() !== [...new Set(pending)].sort().join()) faults.push("the list is not sorted");
  return faults;
}
