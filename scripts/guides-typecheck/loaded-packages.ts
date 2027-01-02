/**
 * Whether `pnpm examples:typecheck` loads one of the packages named as arguments, as
 * `changed=true` on stdout: a PR that changes the published types of only the others
 * skips that step.
 *
 * The set is read from the programs themselves: the `@blazetrails/*` specifiers in the
 * files each example's and the playground's tsconfig.json includes, in the guides' checked
 * code blocks, and in the compilers, whose strings are the imports of the code they
 * generate. It then follows the imports of each package's declarations. It reads a whole
 * package where a program loads some of its files, so it can name a package too many.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";
import { extractBlocks } from "./check.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const COMPILERS = /^packages\/(?:trails-tsc|tsc-core|tse-compiler|activerecord-cli)\/lib\/.*\.ts$/;
const PROGRAMS = /^(?:examples\/.*|packages\/website\/playground)\/tsconfig\.json$/;
const GUIDES = /^packages\/website\/docs\/guides\/.*\.md$/;

/** The workspace package of each dependency installed under another name. */
function aliases(root: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const name of fs.readdirSync(path.join(root, "packages"))) {
    const manifest = path.join(root, "packages", name, "package.json");
    if (!fs.existsSync(manifest)) continue;
    const { dependencies = {} } = JSON.parse(fs.readFileSync(manifest, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    for (const [alias, range] of Object.entries(dependencies)) {
      const target = /^workspace:@blazetrails\/([a-z0-9-]+)@/.exec(range)?.[1];
      if (target !== undefined) found.set(alias, target);
    }
  }
  return found;
}

/** The workspace packages, by directory name, that the programs of `examples:typecheck` load. */
export function loadedPackages(root = REPO_ROOT): Set<string> {
  const renamed = aliases(root);
  const loaded = new Set<string>();
  const read = (text: string): void => {
    for (const [, name] of text.matchAll(/["'`]@blazetrails\/([a-z0-9-]+)/g)) loaded.add(name);
    for (const [alias, name] of renamed) {
      if (text.includes(`"${alias}"`) || text.includes(`"${alias}/`)) loaded.add(name);
    }
  };
  const tracked = execFileSync("git", ["ls-files", "examples", "packages"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  }).split("\n");
  for (const file of tracked) {
    const full = path.join(root, file);
    if (PROGRAMS.test(file)) {
      const { config } = ts.readConfigFile(full, ts.sys.readFile);
      const { fileNames } = ts.parseJsonConfigFileContent(config, ts.sys, path.dirname(full));
      for (const name of fileNames) read(fs.readFileSync(name, "utf8"));
    } else if (GUIDES.test(file)) {
      const { blocks } = extractBlocks(file, fs.readFileSync(full, "utf8"));
      for (const { code, skip } of blocks) if (!skip) read(code);
    } else if (COMPILERS.test(file)) {
      read(fs.readFileSync(full, "utf8"));
    }
  }
  for (const name of loaded) {
    for (const directory of ["dist", "types"]) {
      const dir = path.join(root, "packages", name, directory);
      if (!fs.existsSync(dir)) continue;
      for (const file of fs.readdirSync(dir, { recursive: true, encoding: "utf8" })) {
        if (/\.d\.m?ts$/.test(file)) read(fs.readFileSync(path.join(dir, file), "utf8"));
      }
    }
  }
  return loaded;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const loaded = loadedPackages();
  const changed = process.argv.slice(2).filter((name) => loaded.has(name));
  console.error(`examples:typecheck loads ${changed.join(", ") || "none"} of the changed packages`);
  console.log(`changed=${changed.length > 0}`);
}
