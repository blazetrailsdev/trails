import { readdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const PACKAGES_DIR = fileURLToPath(new URL("../../../../packages/", import.meta.url));

/** Each package that registers class macros under `trails.modelMacros`, and the module it names. */
export async function macroModules(): Promise<Record<string, string>> {
  const modules: Record<string, string> = {};
  for (const dir of await readdir(PACKAGES_DIR)) {
    const path = `${PACKAGES_DIR}${dir}/package.json`;
    const text = await readFile(path, "utf8").catch(() => null);
    if (text === null) continue;
    const manifest = JSON.parse(text) as { name: string; trails?: { modelMacros?: string } };
    const entry = manifest.trails?.modelMacros;
    if (entry !== undefined) modules[manifest.name] = createRequire(path).resolve(entry);
  }
  return modules;
}
