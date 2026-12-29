import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { publishedPackages, REPO_ROOT } from "./type-tests.js";

const PENDING = path.join(REPO_ROOT, "parity/packaged-views-pending.json");

/** The directories a package's `build:templates` compiles with `trails-tsc-views build --in-place`. */
export function packagedViews(script: string): string[] {
  return script
    .split(" && ")
    .filter((command) => command.startsWith("trails-tsc-views build "))
    .map((command) => {
      const dir = /^trails-tsc-views build --views (\S+) --in-place$/.exec(command)?.[1];
      if (dir === undefined) throw new Error(`cannot check the views of: ${command}`);
      return dir;
    });
}

/** Packages whose views fail and are not on `pending`, or pass and are. */
export function viewFaults(
  pending: readonly string[],
  errors: ReadonlyMap<string, readonly string[]>,
): string[] {
  const faults = [...errors]
    .filter(([name, found]) => found.length > 0 && !pending.includes(name))
    .map(([name, found]) => `${name}: ${found.length} type errors in its views`);
  for (const name of pending) {
    if ((errors.get(name) ?? []).length === 0) {
      faults.push(
        `${name}: its views have no type error, so take it off ${path.basename(PENDING)}`,
      );
    }
  }
  return faults;
}

/**
 * One process checks every package, sharing the declaration files they all
 * import: parsing those is most of what a lone `trails-tsc-views build` does.
 */
async function main(): Promise<void> {
  const { buildViews } = (await import(
    pathToFileURL(path.join(REPO_ROOT, "packages/trails-tsc/dist/build-views.js")).href
  )) as typeof import("../../packages/trails-tsc/dist/build-views.js");
  const sourceFiles = new Map();
  const errors = new Map<string, string[]>();
  for (const name of publishedPackages()) {
    const cwd = path.join(REPO_ROOT, "packages", name);
    const { scripts } = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    for (const viewsDir of packagedViews(scripts?.["build:templates"] ?? "")) {
      process.chdir(cwd);
      const { typeErrors } = await buildViews({
        viewsDir,
        inPlace: true,
        check: true,
        sourceFiles,
      });
      errors.set(name, [...(errors.get(name) ?? []), ...typeErrors]);
    }
  }

  const pending = JSON.parse(fs.readFileSync(PENDING, "utf8")) as string[];
  const all = process.argv.includes("--all");
  for (const [name, found] of [...errors].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${name}: ${found.length}${pending.includes(name) ? " (pending)" : ""}`);
    if (all || !pending.includes(name)) for (const error of found) console.log(`  ${error}`);
  }
  const faults = viewFaults(pending, errors);
  for (const fault of faults) console.error(fault);
  if (faults.length > 0) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
