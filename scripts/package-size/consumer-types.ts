/**
 * Checks the declarations every published package ships, as an app that
 * installs them reads them. Run after `pnpm build`.
 *
 * 1. Every `.d.ts` an `exports` map reaches compiles with `skipLibCheck: false`.
 *    The repo and generated apps set `skipLibCheck: true`, which hides an error
 *    inside a declaration file and types what it names as `any`.
 * 2. Every module those files import is one the package declares. A workspace
 *    resolves an undeclared one through devDependencies or the root; an app
 *    that lacks it gets `any`, silently. A module typed by `@types/x` needs
 *    `@types/x` declared as well.
 */
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import { builtinModules } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** The newest standard library, and the one `trails new` writes into an app. */
export const LIBS: Readonly<Record<string, readonly string[]>> = {
  esnext: ["ESNext", "ESNext.Temporal", "DOM", "DOM.Iterable"],
  "generated app": ["ES2022", "ESNext.Temporal", "DOM", "DOM.Iterable"],
};

export interface Manifest {
  name: string;
  private?: boolean;
  types?: string;
  exports?: unknown;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

function typesTargets(exports: unknown): string[] {
  if (exports === null || typeof exports !== "object") return [];
  return Object.entries(exports).flatMap(([key, value]) =>
    key === "types" && typeof value === "string" ? [value] : typesTargets(value),
  );
}

/** The built declaration files that a package's `types` and `exports` reach. */
export function entryDeclarations(dir: string, manifest: Manifest): string[] {
  const targets = [...(manifest.types ? [manifest.types] : []), ...typesTargets(manifest.exports)];
  const files = new Set<string>();
  for (const target of new Set(targets.map((t) => path.normalize(t)))) {
    if (!target.includes("*")) {
      files.add(path.join(dir, target));
      continue;
    }
    const [prefix, suffix] = target.split("*") as [string, string];
    for (const file of fs.globSync(`${prefix}**/*${suffix}`, { cwd: dir })) {
      files.add(path.join(dir, file));
    }
  }
  return [...files].sort();
}

function packageName(specifier: string): string {
  return specifier
    .split("/")
    .slice(0, specifier.startsWith("@") ? 2 : 1)
    .join("/");
}

const RESOLUTION: ts.CompilerOptions = {
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
};

/** Each package that `files` import and `manifest` does not declare, with the first file naming it. */
export function undeclaredImports(
  manifest: Manifest,
  files: readonly string[],
): Map<string, string> {
  const declared = new Set([
    manifest.name,
    ...Object.keys({
      ...manifest.dependencies,
      ...manifest.peerDependencies,
      ...manifest.optionalDependencies,
    }),
  ]);
  const undeclared = new Map<string, string>();
  const seen = new Set<string>();
  for (const file of files) {
    const { importedFiles } = ts.preProcessFile(fs.readFileSync(file, "utf8"), true, false);
    for (const { fileName: specifier } of importedFiles) {
      if (/^(\.|#|node:)/.test(specifier) || seen.has(specifier)) continue;
      seen.add(specifier);
      const name = packageName(specifier);
      if (builtinModules.includes(name)) continue;
      if (!declared.has(name)) {
        if (!undeclared.has(name)) undeclared.set(name, file);
        continue;
      }
      const { resolvedModule } = ts.resolveModuleName(
        specifier,
        file,
        RESOLUTION,
        ts.sys,
        undefined,
        undefined,
        ts.ModuleKind.ESNext,
      );
      const types = resolvedModule?.packageId?.name;
      if (types?.startsWith("@types/") && !declared.has(types) && !undeclared.has(types)) {
        undeclared.set(types, file);
      }
    }
  }
  return undeclared;
}

/** Compiles `files` as an app without `skipLibCheck` does; answers `tsc`'s output, empty when clean. */
export async function compile(files: readonly string[], lib: readonly string[]): Promise<string> {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "package-types-"));
  try {
    const tsconfig = path.join(work, "tsconfig.json");
    const compilerOptions = {
      target: "ES2022",
      lib,
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      types: ["node"],
      typeRoots: [path.join(REPO_ROOT, "packages/activerecord/node_modules/@types")],
    };
    fs.writeFileSync(tsconfig, JSON.stringify({ compilerOptions, files }));
    const tsc = path.join(REPO_ROOT, "node_modules/.bin/tsc");
    const child = spawn(tsc, ["-p", tsconfig, "--pretty", "false"], { cwd: REPO_ROOT });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const code = await new Promise<number | null>((resolve, reject) => {
      child.on("error", reject);
      child.on("close", resolve);
    });
    return code === 0 ? "" : output || `tsc exited ${code}`;
  } finally {
    fs.rmSync(work, { recursive: true });
  }
}

async function main(): Promise<void> {
  const packages = path.join(REPO_ROOT, "packages");
  const all: string[] = [];
  let checked = 0;
  let failed = false;
  for (const name of fs.readdirSync(packages).sort()) {
    const dir = path.join(packages, name);
    if (!fs.existsSync(path.join(dir, "package.json"))) continue;
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, "package.json"), "utf8"),
    ) as Manifest;
    if (manifest.private) continue;
    const files = entryDeclarations(dir, manifest);
    if (files.length === 0) continue;
    const missing = files.filter((file) => !fs.existsSync(file));
    if (missing.length > 0) {
      failed = true;
      console.error(`${manifest.name}: not built: ${path.relative(REPO_ROOT, missing[0])}`);
      continue;
    }
    checked++;
    all.push(...files);
    for (const [module, file] of undeclaredImports(manifest, files)) {
      failed = true;
      console.error(
        `${path.relative(REPO_ROOT, file)}: ${manifest.name} ships types that import "${module}", which its package.json does not declare as a dependency or peer`,
      );
    }
  }
  const outputs = await Promise.all(
    Object.entries(LIBS).map(async ([name, lib]) => [name, await compile(all, lib)] as const),
  );
  for (const [name, output] of outputs) {
    if (output === "") continue;
    failed = true;
    console.error(`\nshipped declarations do not compile (lib: ${name}):\n${output}`);
  }
  console.log(`checked ${all.length} declaration files of ${checked} packages`);
  if (failed) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
