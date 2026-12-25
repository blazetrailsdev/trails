import {
  DEFAULT_SURFACES,
  SURFACES,
  isAppParityConfig,
  type AppParityConfig,
  type Surface,
} from "./config.js";
import { ParityError } from "./parity-error.js";
import { File, getPath } from "./sibling.js";

export interface App {
  name: string;
  rubyRoot: string;
  tsRoot: string;
  surfaces: readonly Surface[];
}

export async function findConfigFile(cwd: string): Promise<string> {
  for (let dir = File.expandPath(cwd); ; dir = File.dirname(dir)) {
    const file = File.join(dir, "parity.config.ts");
    if (await File.isFileAsync(file)) return file;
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
  const { name, rails, port, surfaces = DEFAULT_SURFACES }: AppParityConfig = config;
  const unknown = surfaces.filter((s) => !SURFACES.includes(s));
  if (unknown.length > 0) {
    throw new ParityError(
      `${file}: unknown surface ${unknown.join(", ")}; known: ${SURFACES.join(", ")}`,
    );
  }
  const dir = File.dirname(file);
  const tsRoot = File.expandPath(port.root, dir);
  return {
    name: name ?? File.basename(tsRoot),
    rubyRoot: File.expandPath(rails.root, dir),
    tsRoot,
    surfaces,
  };
}

export async function loadApp(file: string): Promise<App> {
  const mod = (await import(getPath().pathToFileURL!(file).href).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    throw new ParityError(`cannot load ${file}: ${message.trim().replace(/\s*\n\s*/g, " ")}`);
  })) as { default?: unknown };
  return resolveApp(mod.default, file);
}
