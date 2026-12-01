import ts from "typescript-5";
import type { TscPlugin } from "@blazetrails/tsc-core";
import { getFs, getPath } from "@blazetrails/ruby-compat";

interface ModelsPluginModule {
  appModelsPlugin(
    typescript: typeof ts,
    files: ReadonlyMap<string, string>,
    schema?: { path: string; text: string },
  ): TscPlugin;
}

/** @noRailsEquivalent PERMANENT */
export async function modelsPlugins(appRoot: string): Promise<TscPlugin[]> {
  let mod: ModelsPluginModule;
  try {
    const specifier = "@blazetrails/activerecord-cli/ts-plugin";
    mod = (await import(specifier)) as ModelsPluginModule;
  } catch {
    return [];
  }
  const fs = getFs();
  const path = getPath();
  const files = new Map<string, string>();
  const walk = async (dir: string): Promise<void> => {
    let entries: string[];
    try {
      entries = await fs.readdir!(dir);
    } catch {
      return;
    }
    for (const entry of entries.sort()) {
      const full = path.join(dir, entry);
      if (/\.[cm]?tsx?$/u.test(entry) && !entry.endsWith(".d.ts")) {
        files.set(full, await fs.readFile(full, "utf8"));
      } else await walk(full);
    }
  };
  await walk(path.join(appRoot, "app/models"));
  if (files.size === 0) return [];
  const schemaPath = path.join(appRoot, "db/schema.ts");
  const schema = (await fs.exists(schemaPath))
    ? { path: schemaPath, text: await fs.readFile(schemaPath, "utf8") }
    : undefined;
  return [mod.appModelsPlugin(ts, files, schema)];
}
