import { isAppParityConfig, type AppParityConfig } from "./config.js";
import { resolveLevels, type ResolvedLevels, type SurfaceAlias } from "./levels.js";
import { ParityError } from "./parity-error.js";
import { File, getPath } from "./sibling.js";

export const RAILS_MANIFEST = File.join(import.meta.dirname, "rails-manifest.json");

export interface App {
  name: string;
  rubyRoot: string;
  tsRoot: string;
  levels: ResolvedLevels;
  surfaces?: readonly SurfaceAlias[];
  floors?: AppParityConfig["floors"];
  configFile?: string;
  manifest?: string;
}

async function isPackageConfig(file: string): Promise<boolean> {
  const mod = (await import(getPath().pathToFileURL!(file).href).catch(() => ({}))) as {
    default?: unknown;
  };
  const { default: config } = mod;
  if (typeof config !== "object" || config === null) return false;
  return "units" in config && !isAppParityConfig(config);
}

export async function findConfigFile(cwd: string): Promise<string> {
  for (let dir = File.expandPath(cwd); ; dir = File.dirname(dir)) {
    const file = File.join(dir, "parity.config.ts");
    if ((await File.isFileAsync(file)) && !(await isPackageConfig(file))) return file;
    if (File.dirname(dir) === dir) {
      throw new ParityError(`no parity.config.ts found at or above ${cwd}`);
    }
  }
}

export function resolveApp(config: unknown, file: string): App {
  if (!isAppParityConfig(config)) {
    throw new ParityError(
      `${file} must export defineParityConfig({ rails: { root }, port: { root } })`,
    );
  }
  const { name, rails, port, levels, surfaces, floors, readiness }: AppParityConfig = config;
  if (readiness !== undefined && typeof readiness?.manifest !== "string") {
    throw new ParityError(`${file}: readiness needs a manifest path`);
  }
  let resolved: ResolvedLevels;
  try {
    resolved = resolveLevels(levels, surfaces, floors);
  } catch (error) {
    if (error instanceof ParityError) throw new ParityError(`${file}: ${error.message}`);
    throw error;
  }
  const dir = File.dirname(file);
  const tsRoot = File.expandPath(port.root, dir);
  return {
    name: name ?? File.basename(tsRoot),
    rubyRoot: File.expandPath(rails.root, dir),
    tsRoot,
    levels: resolved,
    surfaces,
    floors,
    configFile: file,
    manifest: readiness && File.expandPath(readiness.manifest, dir),
  };
}

export async function importConfig(file: string): Promise<unknown> {
  const mod = (await import(getPath().pathToFileURL!(file).href).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    throw new ParityError(`cannot load ${file}: ${message.trim().replace(/\s*\n\s*/g, " ")}`);
  })) as { default?: unknown };
  return mod.default;
}

export async function loadApp(file: string): Promise<App> {
  const app = resolveApp(await importConfig(file), file);
  app.manifest ??= RAILS_MANIFEST;
  return app;
}
