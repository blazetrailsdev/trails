import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { modelMacros, type ModelMacros } from "../type-virtualization/model-macros.js";

interface Manifest {
  dependencies?: object;
  devDependencies?: object;
  trails?: { modelMacros?: string };
}

type Registration = Readonly<Record<string, unknown>> | null;

function readManifest(manifest: string): Manifest | undefined {
  try {
    return JSON.parse(fs.readFileSync(manifest, "utf8")) as Manifest;
  } catch {
    return undefined;
  }
}

function nearest(dir: string, file: string): string | undefined {
  for (;;) {
    const found = path.join(dir, file);
    if (fs.existsSync(found)) return found;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function load(manifest: string): Registration | undefined {
  const entry = readManifest(manifest)?.trails?.modelMacros;
  if (entry === undefined) return null;
  const require = createRequire(manifest);
  let resolved: string;
  try {
    resolved = require.resolve(entry);
  } catch {
    return undefined;
  }
  try {
    return require(resolved) as Registration;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`trails.modelMacros of ${manifest} could not be loaded: ${reason}`, { cause });
  }
}

/** @noRailsEquivalent PERMANENT */
export function registeredMacros(
  root: string,
  loaded: Map<string, Registration> = new Map(),
): ModelMacros {
  const app = nearest(root, "package.json");
  if (app === undefined) return modelMacros([]);
  const { dependencies, devDependencies } = readManifest(app) ?? {};
  const modules: Exclude<Registration, null>[] = [];
  const packages = Object.keys({ ...dependencies, ...devDependencies }).map((name) =>
    nearest(path.dirname(app), path.join("node_modules", name, "package.json")),
  );
  for (const found of [app, ...packages]) {
    if (found === undefined) continue;
    const manifest = fs.realpathSync(found);
    const registration = loaded.has(manifest) ? loaded.get(manifest) : load(manifest);
    if (registration !== undefined) loaded.set(manifest, registration);
    if (registration != null) modules.push(registration);
  }
  return modelMacros(modules);
}
