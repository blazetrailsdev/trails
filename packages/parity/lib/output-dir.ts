/**
 * Where the compare tooling keeps what it generates. `PARITY_OUTPUT_DIR`, an
 * absolute path, moves all of it, so two scoped runs with a directory each
 * cannot read each other's manifests. The Ruby extractors and
 * `eslint/manifest-dir.mjs` read the same variable.
 */
import * as path from "path";

export const ROOT_DIR = path.resolve(import.meta.dirname, "../../..");

function override(): string | undefined {
  const dir = process.env.PARITY_OUTPUT_DIR;
  if (!dir) return undefined;
  if (!path.isAbsolute(dir)) throw new Error(`PARITY_OUTPUT_DIR must be absolute, got ${dir}`);
  return dir;
}

/** The directory `tool` writes to in `root`; the override moves only this checkout's. */
export function outputDir(tool: "api-compare" | "test-compare", root: string = ROOT_DIR): string {
  const dir = path.resolve(root) === ROOT_DIR ? override() : undefined;
  return dir === undefined
    ? path.join(root, "packages/parity/lib", tool, "output")
    : path.join(dir, tool);
}

/** The directory of the gitignored ESLint manifests, `manifestDir` unless moved. */
export function generatedManifestDir(manifestDir: string): string {
  const dir = override();
  return dir === undefined ? manifestDir : path.join(dir, "eslint");
}
