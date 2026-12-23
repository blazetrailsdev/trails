import * as path from "path";
import { configOutputDir, type OutputTool } from "./config.js";
import { ROOT_DIR, parityConfig } from "./root.js";

export { ROOT_DIR };

function override(): string | undefined {
  const dir = process.env.PARITY_OUTPUT_DIR;
  if (!dir) return undefined;
  if (!path.isAbsolute(dir)) throw new Error(`PARITY_OUTPUT_DIR must be absolute, got ${dir}`);
  return dir;
}

/**
 * The directory `tool` writes to in `root`. `PARITY_OUTPUT_DIR`, an absolute
 * path, moves this checkout's, so two scoped runs with a directory each cannot
 * read each other's manifests. The Ruby extractors and `eslint/manifest-dir.mjs`
 * read the same variable.
 */
export function outputDir(tool: OutputTool, root: string = ROOT_DIR): string {
  const dir = path.resolve(root) === ROOT_DIR ? override() : undefined;
  return dir === undefined ? configOutputDir(parityConfig, root, tool) : path.join(dir, tool);
}

/** The directory of the gitignored ESLint manifests, `manifestDir` unless moved. */
export function generatedManifestDir(manifestDir: string): string {
  const dir = override();
  return dir === undefined ? manifestDir : path.join(dir, "eslint");
}
