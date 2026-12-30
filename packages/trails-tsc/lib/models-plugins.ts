import ts from "typescript-5";
import type { TscPlugin } from "@blazetrails/tsc-core";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";

interface ModelsPluginModule {
  init(modules: { typescript: typeof ts }): { create(info: unknown): ts.LanguageService };
  appModelsPlugin(
    typescript: typeof ts,
    files: ReadonlyMap<string, string>,
    schema?: { path: string; text: string },
    caches?: undefined,
    inputs?: { root?: string },
  ): TscPlugin;
}

export const MODELS_PLUGIN = "@blazetrails/activerecord-cli/ts-plugin";

/** @noRailsEquivalent PERMANENT */
export async function loadModelsPlugin(): Promise<ModelsPluginModule | null> {
  try {
    return (await import(MODELS_PLUGIN)) as ModelsPluginModule;
  } catch (err) {
    const { code, message } = err as { code?: string; message?: string };
    if (code === "ERR_MODULE_NOT_FOUND" && message?.includes(MODELS_PLUGIN) === true) return null;
    throw err;
  }
}

async function modelFiles(dir: string, files: Map<string, string>): Promise<void> {
  const fs = getFs();
  const path = getPath();
  if (!(await fs.exists(dir))) return;
  for (const entry of (await fs.readdir!(dir)).sort()) {
    const full = path.join(dir, entry);
    if ((await fs.stat!(full)).isDirectory()) await modelFiles(full, files);
    else if (/\.[cm]?tsx?$/u.test(entry) && !entry.endsWith(".d.ts")) {
      files.set(full, await fs.readFile(full, "utf8"));
    }
  }
}

async function projectFileNames(appRoot: string): Promise<readonly string[] | null> {
  const fs = getFs();
  const path = getPath();
  const configPath = path.join(appRoot, "tsconfig.json");
  if (!(await fs.exists(configPath))) return null;
  const configFile = ts.parseConfigFileTextToJson(
    configPath,
    await fs.readFile(configPath, "utf8"),
  );
  if (configFile.error !== undefined) return null;
  return ts.parseJsonConfigFileContent(configFile.config, ts.sys, appRoot).fileNames;
}

/** @noRailsEquivalent PERMANENT */
export async function modelsPlugins(
  appRoot: string,
  fileNames?: readonly string[],
): Promise<TscPlugin[]> {
  const mod = await loadModelsPlugin();
  if (mod === null) return [];
  const fs = getFs();
  const path = getPath();
  const files = new Map<string, string>();
  await modelFiles(path.join(appRoot, "app"), files);
  for (const file of fileNames ?? (await projectFileNames(appRoot)) ?? []) {
    if (files.has(file) || !/\.[cm]?tsx?$/u.test(file) || file.endsWith(".d.ts")) continue;
    files.set(file, await fs.readFile(file, "utf8"));
  }
  if (files.size === 0) return [];
  const schemaPath = path.join(appRoot, "db/schema.ts");
  const schema = (await fs.exists(schemaPath))
    ? { path: schemaPath, text: await fs.readFile(schemaPath, "utf8") }
    : undefined;
  return [mod.appModelsPlugin(ts, files, schema, undefined, { root: appRoot })];
}
