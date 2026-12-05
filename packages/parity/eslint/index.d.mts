import type { ESLint } from "eslint";
import type { ParityConfig } from "../lib/config.js";

export function configureParityPlugin(parityConfig: ParityConfig, rootDir: string): void;

declare const plugin: ESLint.Plugin;
export default plugin;
