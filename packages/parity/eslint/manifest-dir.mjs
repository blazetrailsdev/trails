/**
 * Where the parity rules read their generated manifests
 * (`rails-private-methods.json`, `rails-test-names.json`, …): the
 * `eslintManifestDir` a `parity.config.ts` names (RFC 0272), seated by
 * `configureParityPlugin` before ESLint runs a rule.
 */
import * as path from "path";

/** The gitignored manifests, which `PARITY_OUTPUT_DIR` moves (`lib/output-dir.ts`). */
const GENERATED = new Set([
  "rails-private-methods.json",
  "rails-file-structure-method-order.json",
  "rails-test-names.json",
]);

let manifestDir = null;

/** Seats the manifest directory, an absolute path. */
export function setManifestDir(dir) {
  manifestDir = dir;
}

/** The absolute path of manifest `name` under the configured directory. */
export function manifestPath(name) {
  if (manifestDir === null) {
    throw new Error(
      `@blazetrails/parity/eslint: no manifest directory for ${name}; ` +
        "call configureParityPlugin(parityConfig, rootDir) first",
    );
  }
  const moved = process.env.PARITY_OUTPUT_DIR;
  return moved && GENERATED.has(name)
    ? path.join(moved, "eslint", name)
    : path.join(manifestDir, name);
}
