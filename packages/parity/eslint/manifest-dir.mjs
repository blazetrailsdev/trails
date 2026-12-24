/**
 * Where the parity rules read their generated manifests
 * (`rails-private-methods.json`, `rails-test-names.json`, …): the
 * `eslintManifestDir` a `parity.config.ts` names (RFC 0272), seated by
 * `configureParityPlugin` before ESLint runs a rule. ESLint loads the nearest
 * config of each file, so one process may hold several; a file reads what the
 * innermost configured root above it seated.
 */
import * as fs from "fs";
import * as path from "path";

const GENERATED = new Set([
  "rails-private-methods.json",
  "rails-file-structure-method-order.json",
  "rails-test-names.json",
]);

const seated = new Map();
let latest = null;

let workspace = null;
function workspaceRoot() {
  if (workspace) return workspace;
  let dir = import.meta.dirname;
  while (dir !== path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "pnpm-workspace.yaml"))) return (workspace = dir);
    dir = path.dirname(dir);
  }
  return (workspace = process.cwd());
}

/**
 * Seats the manifest directory, an absolute path, of the files under `root`,
 * and the absolute path of the ruby-compat subpath map, if its config names one.
 */
export function setManifestDir(dir, root = workspaceRoot(), subpathMap = null) {
  latest = { dir, root, subpathMap };
  seated.set(root, latest);
}

function configOf(filename) {
  if (filename === undefined || seated.size < 2) return latest;
  const file = path.resolve(filename);
  let nearest = null;
  for (const config of seated.values())
    if (file.startsWith(config.root + path.sep) && config.root.length > (nearest?.root.length ?? 0))
      nearest = config;
  if (nearest === null)
    throw new Error(
      `@blazetrails/parity/eslint: ${file} is under none of the configured roots ` +
        [...seated.keys()].join(", "),
    );
  return nearest;
}

/** `filename` relative to the root of the config that lints it, with forward slashes. */
export function relFromRoot(filename) {
  const root = configOf(filename)?.root ?? workspaceRoot();
  return path.relative(root, filename).split(path.sep).join("/");
}

/** The ruby-compat subpath map of the config that lints `filename`, or null. */
export function subpathMapPath(filename) {
  return configOf(filename)?.subpathMap ?? null;
}

/**
 * The absolute path of manifest `name` for the linted `filename` (omitted, for
 * the config seated last), under its configured directory, or under
 * `PARITY_OUTPUT_DIR` for the gitignored ones (`lib/output-dir.ts`).
 */
export function manifestPath(name, filename) {
  const config = configOf(filename);
  if (config === null) {
    throw new Error(
      `@blazetrails/parity/eslint: no manifest directory for ${name}; ` +
        "call configureParityPlugin(parityConfig, rootDir) first",
    );
  }
  const moved = process.env.PARITY_OUTPUT_DIR;
  return moved && GENERATED.has(name)
    ? path.join(moved, "eslint", name)
    : path.join(config.dir, name);
}

const manifests = new Map();

/** The `files` manifest at `file`, read once a process; empty when it is absent. */
export function loadManifestFile(file) {
  let manifest = manifests.get(file);
  if (manifest === undefined) {
    manifest = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { files: {} };
    manifests.set(file, manifest);
  }
  return manifest;
}
