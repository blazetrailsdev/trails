export type Surface = "api" | "tests" | "deps";

export const SURFACES: readonly Surface[] = ["api", "tests", "deps"];

export const DEFAULT_SURFACES: readonly Surface[] = ["api", "tests"];

export interface AppParityConfig {
  name?: string;
  rails: { root: string };
  port: { root: string };
  surfaces?: readonly Surface[];
}

export function defineParityConfig(config: AppParityConfig): AppParityConfig {
  return config;
}

export function isAppParityConfig(value: unknown): value is AppParityConfig {
  const config = value as Partial<AppParityConfig> | null | undefined;
  return typeof config?.rails?.root === "string" && typeof config.port?.root === "string";
}
