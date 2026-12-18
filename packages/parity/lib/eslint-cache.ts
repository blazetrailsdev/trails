/**
 * Runs an ESLint gate with `--cache --cache-strategy content`, keyed by every
 * input its rules read that ESLint's own cache does not see: the generated
 * manifests (gitignored, so a plain `--cache` would replay a verdict built from
 * a stale one), the rule and config sources, the files it lints, and, for the
 * type-aware rules, the sources of every `@blazetrails/*` package a linted
 * package depends on.
 *
 *   tsx packages/parity/lib/eslint-cache.ts <gate> -- <eslint args>
 *
 * The cache sits under the shared cache root, so worktrees share it and CI's
 * `actions/cache` of `.git/parity-cache` carries it between runs. A changed
 * input names a new directory, and the gate's older ones are removed.
 */
import * as fs from "fs/promises";
import * as path from "path";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import { contentFingerprint, sharedCacheDir } from "./shared-cache.js";
import { ROOT_DIR, generatedManifestDir } from "./output-dir.js";

const run = promisify(execFile);

/** Inputs every gate's rules read, beside the generated manifests. */
export const BASE_INPUTS = [
  "eslint.config.mjs",
  "tsconfig.json",
  "packages/*/tsconfig*.json",
  "parity.config.ts",
  "packages/*/parity.config.ts",
  "packages/parity/eslint",
  "packages/parity/lib",
  "parity",
  "pnpm-lock.yaml",
  "vendor/sources.lock.json",
];

/** The gitignored outputs gate rules read: the ESLint manifests and the AR test-deps. */
function generatedDirs(): string[] {
  return [
    generatedManifestDir(path.join(ROOT_DIR, "packages/parity/eslint")),
    path.join(ROOT_DIR, "scripts/test-deps/output"),
  ];
}

async function filesIn(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
}

/** The content key of `inputs` (git pathspecs, tracked or untracked) and the generated outputs. */
export async function cacheKey(inputs: readonly string[]): Promise<string> {
  const { stdout } = await run(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...inputs],
    { cwd: ROOT_DIR, maxBuffer: 1 << 28 },
  );
  const tracked = [...new Set(stdout.split("\0").filter(Boolean))].map((f) =>
    path.join(ROOT_DIR, f),
  );
  const present = (
    await Promise.all(
      tracked.map((f) =>
        fs.stat(f).then(
          (s) => (s.isFile() ? f : null),
          () => null,
        ),
      ),
    )
  ).filter((f) => f !== null);
  const generated = (await Promise.all(generatedDirs().map(filesIn))).flat();
  return (await contentFingerprint([...new Set([...present, ...generated])], ROOT_DIR)).slice(
    0,
    16,
  );
}

/** The linted paths, and the `lib/` of each package their packages depend on, transitively. */
export async function lintInputs(eslintArgs: readonly string[]): Promise<string[]> {
  const targets = eslintArgs.filter((arg) => /^packages(\/|$)/.test(arg));
  const queue = targets.flatMap((arg) => /^packages\/([^/]+)\//.exec(arg)?.[1] ?? []);
  const seen = new Set<string>();
  for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
    if (seen.has(dir)) continue;
    seen.add(dir);
    const raw = await fs
      .readFile(path.join(ROOT_DIR, "packages", dir, "package.json"), "utf8")
      .catch(() => "{}");
    const pkg = JSON.parse(raw) as Record<string, Record<string, string> | undefined>;
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies })) {
      if (dep.startsWith("@blazetrails/")) queue.push(dep.slice("@blazetrails/".length));
    }
  }
  return [...targets, ...[...seen].map((dir) => `packages/${dir}/lib`)];
}

async function main(argv: string[]): Promise<number> {
  const split = argv.indexOf("--");
  if (split !== 1) throw new Error("usage: eslint-cache.ts <gate> -- <eslint args>");
  const gate = argv[0];
  const eslintArgs = argv.slice(split + 1);
  const key = await cacheKey([...BASE_INPUTS, ...(await lintInputs(eslintArgs))]);
  const root = path.join(
    (await sharedCacheDir(ROOT_DIR)) ?? path.join(ROOT_DIR, ".cache"),
    "eslint",
  );
  await fs.mkdir(root, { recursive: true });
  for (const old of await fs.readdir(root)) {
    if (old.startsWith(`${gate}-`) && old !== `${gate}-${key}`) {
      await fs.rm(path.join(root, old), { recursive: true, force: true });
    }
  }
  const location = path.join(root, `${gate}-${key}`, "cache.json");
  console.log(`eslint-cache: ${gate} keyed ${key}`);
  const args = ["--cache", "--cache-strategy", "content", "--cache-location", location];
  const child = spawn("pnpm", ["exec", "eslint", ...args, ...eslintArgs], {
    cwd: ROOT_DIR,
    stdio: "inherit",
  });
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    },
  );
}
