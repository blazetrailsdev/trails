import type { FloorsConfig, LevelsConfig, SurfaceAlias } from "./levels.js";

export type Surface = "api" | "tests" | "models" | "schema" | "deps";

export const SURFACES: readonly Surface[] = ["api", "tests", "models", "schema", "deps"];

export const DEFAULT_SURFACES = ["api", "tests", "schema"] as const;

export interface AppParityConfig {
  name?: string;
  rails: { root: string };
  port: { root: string };
  levels?: LevelsConfig;
  surfaces?: readonly SurfaceAlias[];
  floors?: FloorsConfig;
  readiness?: { manifest: string };
}

export function defineParityConfig(config: AppParityConfig): AppParityConfig {
  return config;
}

export function isAppParityConfig(value: unknown): value is AppParityConfig {
  const config = value as Partial<AppParityConfig> | null | undefined;
  return typeof config?.rails?.root === "string" && typeof config.port?.root === "string";
}
